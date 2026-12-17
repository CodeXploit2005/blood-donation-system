import { Response } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { Registration } from '../models/Registration';
import { BloodDonationEvent } from '../models/BloodDonationEvent';
import { User } from '../models/User';
import { AuthRequest } from '../middleware/authMiddleware';
import { evaluateHealthScreening } from '../services/screeningService';
import { generateRegistrationQR } from '../services/qrService';
import { successResponse, errorResponse } from '../utils/response';
import { resolveEventStatus } from '../services/eventStatusService';
import { getEventDonationSummaries, emptyDonationSummary } from '../services/eventDonationService';
import { donorBirthDate, donorPhone, donorName, donorEmail } from '../utils/donorValidation';
import { birthDateError, vietnamToday } from '../utils/donorEligibility';

export const createRegistrationSchema = z.object({
  body: z.object({
    eventId: z.string({ required_error: 'Vui lòng chọn đợt hiến máu' }).min(1, 'Mã đợt hiến máu là bắt buộc'),
    fullName: donorName,
    phone: donorPhone,
    email: donorEmail,
    dateOfBirth: donorBirthDate,
    gender: z.enum(['male', 'female', 'other'], { errorMap: () => ({ message: 'Vui lòng chọn giới tính' }) }).optional(),
    identityCardNumber: z.string().optional(),
    bloodType: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'unknown']).default('unknown'),
    weight: z.coerce.number({ required_error: 'Vui lòng nhập cân nặng' }).min(35, 'Cân nặng phải từ 35kg trở lên'),
    height: z.coerce.number().optional(),
    preferredTimeSlot: z.string().default('08:00 - 10:00'),
    agreeTerms: z.literal(true, { errorMap: () => ({ message: 'Bạn phải đồng ý với cam kết hiến máu tự nguyện' }) }),
    healthInfo: z
      .object({
        hasFever: z.boolean().default(false),
        hasChronicDisease: z.boolean().default(false),
        takingMedication: z.boolean().default(false),
        recentSurgery: z.boolean().default(false),
        lastDonationDate: z.string().optional(),
        hasTattooOrPiercingIn6Months: z.boolean().default(false),
        isPregnantOrNursing: z.boolean().default(false),
        notes: z.string().optional(),
      })
      .default({}),
  }),
});

export const updateRegistrationSchema = z.object({ body: z.object({
  donationStatus: z.enum(['screened_eligible', 'screened_ineligible', 'donated', 'cancelled']).optional(),
  confirmedBloodType: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']).optional(),
  donationVolume: z.number().int().min(200).max(500).optional(),
  reason: z.string().trim().max(500).optional(),
  screeningResult: z.object({
    doctorConclusion: z.enum(['eligible', 'ineligible', 'deferred']),
    hemoglobin: z.number().positive().optional(),
    bloodPressure: z.string().max(40).optional(),
    notes: z.string().max(2000).optional(),
  }).optional(),
}) });

export const createRegistration = async (req: AuthRequest, res: Response): Promise<void> => {
  let reservedEventId: mongoose.Types.ObjectId | undefined;
  try {
    if (!req.user) {
      errorResponse(res, 'Vui lòng đăng nhập để đăng ký hiến máu', 401);
      return;
    }

    const {
      eventId,
      fullName,
      phone,
      email,
      dateOfBirth,
      gender,
      identityCardNumber,
      bloodType,
      weight,
      height,
      preferredTimeSlot,
      healthInfo = {},
    } = req.body;

    const event = await BloodDonationEvent.findById(eventId);
    if (!event) {
      errorResponse(res, 'Không tìm thấy đợt hiến máu', 404);
      return;
    }

    {
      const effectiveStatus = resolveEventStatus(
        event.startDate,
        event.endDate,
        event.status,
        new Date(),
        event.statusMode
      );
      if (effectiveStatus !== event.status) {
        event.status = effectiveStatus;
        await event.save();
      }
    }

    if (event.status !== 'open') {
      errorResponse(
        res,
        event.status === 'upcoming'
          ? 'Đợt hiến máu này chưa mở cổng đăng ký'
          : 'Đợt hiến máu này đã đóng cổng tiếp nhận hoặc đã hoàn thành',
        400
      );
      return;
    }

    const referenceDate = [vietnamToday(), vietnamToday(event.startDate)].sort().at(-1)!;
    const eligibilityError = birthDateError(dateOfBirth, referenceDate);
    if (eligibilityError) {
      errorResponse(res, eligibilityError, 422);
      return;
    }

    // Check if user has already registered for this event
    const existing = await Registration.findOne({
      userId: req.user._id,
      eventId: event._id,
    });

    if (existing && existing.donationStatus !== 'cancelled') {
      errorResponse(res, 'Bạn đã đăng ký tham gia đợt hiến máu này rồi', 400);
      return;
    }

    // Reserve a place atomically so concurrent requests cannot exceed capacity.
    const reserved = await BloodDonationEvent.findOneAndUpdate({
      _id: event._id, status: 'open', endDate: { $gt: new Date() },
      $expr: { $lt: ['$currentParticipants', '$maxParticipants'] },
    }, { $inc: { currentParticipants: 1 } }, { new: true });
    if (!reserved) {
      errorResponse(res, 'Đợt hiến máu đã đạt đủ số lượng người đăng ký tối đa', 400);
      return;
    }
    reservedEventId = event._id as mongoose.Types.ObjectId;

    // Automatic medical screening evaluation
    const parsedHealthInfo = {
      ...healthInfo,
      lastDonationDate: healthInfo.lastDonationDate ? new Date(healthInfo.lastDonationDate) : undefined,
    };
    const screening = evaluateHealthScreening(weight, parsedHealthInfo, gender);

    // Create a temporary Registration document ID to sign QR
    const tempRegId = existing?._id || new mongoose.Types.ObjectId();
    const qrResult = await generateRegistrationQR(
      tempRegId.toString(),
      req.user._id.toString(),
      event._id.toString()
    );

    const initialDonationStatus =
      screening.result === 'ineligible' ? 'screened_ineligible' : 'registered';

    const registrationData = {
      _id: tempRegId,
      userId: req.user._id,
      eventId: event._id,
      fullName,
      phone,
      email: email.toLowerCase(),
      dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : undefined,
      gender,
      identityCardNumber,
      bloodType: bloodType || req.user.bloodType || 'unknown',
      confirmedBloodType: null,
      weight,
      height,
      preferredTimeSlot: preferredTimeSlot || '08:00 - 10:00',
      healthInfo: parsedHealthInfo,
      screeningResult: {
        doctorConclusion: screening.doctorConclusion,
        notes: screening.notes,
        reasons: screening.reasons,
      },
      donationVolume: null,
      donationStatus: initialDonationStatus,
      qrCode: qrResult,
      checkIn: {
        status: 'pending',
      },
    };
    // Reuse the cancelled document; the unique user/event index stays intact.
    const newRegistration = existing
      ? await Registration.findOneAndUpdate(
          { _id: existing._id, donationStatus: 'cancelled' },
          { $set: { ...registrationData, registeredAt: new Date() }, $inc: { __v: 1 } },
          { new: true, runValidators: true })
      : await Registration.create(registrationData);
    if (!newRegistration) {
      await BloodDonationEvent.updateOne({ _id: reservedEventId }, { $inc: { currentParticipants: -1 } });
      reservedEventId = undefined;
      errorResponse(res, 'Đơn đăng ký vừa được thay đổi. Vui lòng tải lại.', 409); return;
    }
    reservedEventId = undefined;

    // Update user profile if empty
    await User.findByIdAndUpdate(req.user._id, {
      ...(bloodType && bloodType !== 'unknown' && { bloodType }),
      ...(phone && { phone }),
      ...(identityCardNumber && { identityCardNumber }),
    });

    const populatedReg = await Registration.findById(newRegistration._id)
      .populate('eventId', 'title location addressDetails startDate endDate organizer contactPhone')
      .populate('userId', 'fullName email phone');

    successResponse(
      res,
      {
        registration: populatedReg,
        screeningEvaluation: screening,
      },
      screening.result === 'eligible'
        ? 'Đăng ký tham gia hiến máu thành công!'
        : screening.result === 'deferred'
        ? 'Đăng ký thành công. Bạn cần bác sĩ tư vấn thêm tại sự kiện.'
        : 'Đơn đăng ký không đáp ứng tiêu chuẩn y tế tạm thời.',
      201
    );
  } catch (error: any) {
    if (reservedEventId) await BloodDonationEvent.updateOne({ _id: reservedEventId }, { $inc: { currentParticipants: -1 } });
    if (error.code === 11000) {
      errorResponse(res, 'Bạn đã có đơn đăng ký trong đợt hiến máu này', 409); return;
    }
    errorResponse(res, error.message || 'Lỗi khi đăng ký hiến máu', 500, error);
  }
};

export const getMyRegistrations = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    if (!req.user) {
      errorResponse(res, 'Vui lòng đăng nhập', 401);
      return;
    }

    const registrations = await Registration.find({ userId: req.user._id })
      .populate('eventId', 'title location addressDetails startDate endDate status organizer contactPhone')
      .sort({ registeredAt: -1 })
      .lean();

    successResponse(res, registrations, 'Lấy danh sách đơn đăng ký thành công');
  } catch (error: any) {
    errorResponse(res, error.message || 'Lỗi khi lấy danh sách đăng ký', 500, error);
  }
};

export const getRegistrationById = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const registration = await Registration.findById(id)
      .populate('eventId')
      .populate('userId', 'fullName email phone identityCardNumber')
      .populate('checkIn.checkedInBy', 'fullName email');

    if (!registration) {
      errorResponse(res, 'Không tìm thấy thông tin đăng ký', 404);
      return;
    }

    if (
      req.user &&
      !['admin', 'staff'].includes(req.user.role) &&
      registration.userId._id.toString() !== req.user._id.toString()
    ) {
      errorResponse(res, 'Bạn không có quyền truy cập đơn đăng ký này', 403);
      return;
    }

    successResponse(res, registration, 'Lấy thông tin đăng ký thành công');
  } catch (error: any) {
    errorResponse(res, error.message || 'Lỗi khi lấy thông tin đăng ký', 500, error);
  }
};

export const getEventRegistrations = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { eventId } = req.params;
    const { status, donationStatus, screening, checkin, q, page = 1, limit = 20 } = req.query;

    const query: any = { eventId };

    if (donationStatus && donationStatus !== 'all') {
      query.donationStatus = donationStatus;
    } else if (status && status !== 'all') {
      query.donationStatus = status;
    }

    if (screening && screening !== 'all') {
      query['screeningResult.doctorConclusion'] = screening;
    }

    if (checkin === 'true' || checkin === 'checked_in') {
      query['checkIn.status'] = 'checked_in';
    } else if (checkin === 'false' || checkin === 'pending') {
      query['checkIn.status'] = 'pending';
    }

    if (q) {
      const searchRegex = new RegExp(String(q), 'i');
      query.$or = [
        { fullName: searchRegex },
        { phone: searchRegex },
        { email: searchRegex },
        { 'qrCode.code': searchRegex },
      ];
    }

    const pageNum = Math.max(1, Number(page));
    const limitNum = Math.max(1, Number(limit));
    const skip = (pageNum - 1) * limitNum;

    const [registrations, total, event] = await Promise.all([
      Registration.find(query)
        .sort({ registeredAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .populate('userId', 'fullName email phone')
        .populate('checkIn.checkedInBy', 'fullName')
        .lean(),
      Registration.countDocuments(query),
      BloodDonationEvent.findById(eventId).select('title location startDate endDate maxParticipants'),
    ]);

    successResponse(
      res,
      { registrations, event, donationSummary: event ? (await getEventDonationSummaries([event._id])).get(String(event._id)) || emptyDonationSummary() : emptyDonationSummary() },
      'Lấy danh sách người đăng ký thành công',
      200,
      {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum),
      }
    );
  } catch (error: any) {
    errorResponse(res, error.message || 'Lỗi khi lấy danh sách đăng ký sự kiện', 500, error);
  }
};

export const updateRegistrationStatus = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    if (req.body.donationStatus === 'cancelled') {
      await cancelRegistration(req, res);
      return;
    }
    const { id } = req.params;
    const { donationStatus, confirmedBloodType, donationVolume, screeningResult } = req.body;

    const existingRegistration = await Registration.findById(id);
    if (!existingRegistration) {
      errorResponse(res, 'Không tìm thấy đơn đăng ký', 404);
      return;
    }
    if (existingRegistration.donationStatus === 'cancelled') {
      errorResponse(res, 'Không thể cập nhật kết quả hiến máu cho đơn đã hủy', 422);
      return;
    }

    const nextDonationStatus = donationStatus || existingRegistration.donationStatus;
    const nextVolume = donationVolume !== undefined ? donationVolume : existingRegistration.donationVolume;
    const nextBloodType = confirmedBloodType !== undefined ? confirmedBloodType : existingRegistration.confirmedBloodType;
    if (screeningResult || ['screened_eligible', 'screened_ineligible'].includes(donationStatus)) {
      if (req.user?.role !== 'staff' || existingRegistration.checkIn.status !== 'checked_in' || existingRegistration.donationStatus === 'donated') {
        errorResponse(res, 'Chỉ nhân viên y tế được khám cho người đã có mặt và chưa hoàn tất hiến máu', 422); return;
      }
      const expectedStatus = screeningResult?.doctorConclusion === 'eligible' ? 'screened_eligible' : 'screened_ineligible';
      if (!screeningResult || !['eligible', 'ineligible', 'deferred'].includes(screeningResult.doctorConclusion) || donationStatus !== expectedStatus) {
        errorResponse(res, 'Trạng thái phải khớp kết luận khám của nhân viên y tế', 422); return;
      }
    }
    if (nextDonationStatus === 'donated' && (existingRegistration.checkIn.status !== 'checked_in' || !['screened_eligible', 'donated'].includes(existingRegistration.donationStatus) || existingRegistration.screeningResult.doctorConclusion !== 'eligible')) {
      errorResponse(res, 'Cần điểm danh và có kết luận khám đủ điều kiện trước khi ghi nhận đã hiến máu', 422); return;
    }
    if (nextDonationStatus === 'donated' && existingRegistration.donationStatus === 'screened_ineligible') {
      errorResponse(res, 'Cần nhân viên y tế đánh giá lại đơn không đủ điều kiện trước khi ghi nhận hiến máu', 422); return;
    }
    if (nextDonationStatus === 'donated' && (!Number.isInteger(nextVolume) || Number(nextVolume) < 200 || Number(nextVolume) > 500 || !nextBloodType || !['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].includes(nextBloodType))) {
      errorResponse(res, 'Ghi nhận hiến máu cần thể tích thực tế 200–500 ml và nhóm máu đã xác nhận', 422); return;
    }
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
    if (reason.length > 500) { errorResponse(res, 'Lý do điều chỉnh tối đa 500 ký tự', 422); return; }
    const resultChanged = nextVolume !== existingRegistration.donationVolume || nextBloodType !== existingRegistration.confirmedBloodType || nextDonationStatus !== existingRegistration.donationStatus;
    if (existingRegistration.donationStatus === 'donated' && resultChanged && !reason) {
      errorResponse(res, 'Vui lòng nhập lý do điều chỉnh kết quả hiến máu', 422); return;
    }
    const updated = await Registration.findOneAndUpdate(
      { _id: id, __v: existingRegistration.__v, donationStatus: existingRegistration.donationStatus },
      {
        $inc: { __v: 1 },
        ...(resultChanged && { $push: { resultHistory: {
          at: new Date(), actorId: req.user!._id, actorName: req.user!.fullName, actorRole: req.user!.role,
          reason: screeningResult
            ? 'Khám trực tiếp: ' + (screeningResult.doctorConclusion === 'eligible' ? 'Đủ điều kiện'
              : screeningResult.doctorConclusion === 'deferred' ? 'Tạm hoãn' : 'Không đủ điều kiện')
            : reason || 'Ghi nhận kết quả lần đầu',
          before: { donationStatus: existingRegistration.donationStatus, donationVolume: existingRegistration.donationVolume, confirmedBloodType: existingRegistration.confirmedBloodType },
          after: { donationStatus: nextDonationStatus, donationVolume: nextVolume, confirmedBloodType: nextBloodType },
        } } }),
        ...(donationStatus && { donationStatus }),
        ...(confirmedBloodType !== undefined && { confirmedBloodType }),
        ...(donationVolume !== undefined && { donationVolume }),
        ...(screeningResult && { screeningResult }),
      },
      { new: true, runValidators: true }
    ).populate('eventId', 'title');

    if (!updated) {
      errorResponse(res, 'Kết quả vừa được thay đổi ở nơi khác. Vui lòng tải lại trước khi lưu.', 409);
      return;
    }

    const donatedCount = await Registration.countDocuments({ eventId: updated.eventId._id, donationStatus: 'donated' });
    await BloodDonationEvent.findByIdAndUpdate(updated.eventId._id, { $set: { collectedBloodUnits: donatedCount } });
    successResponse(res, updated, 'Cập nhật trạng thái đăng ký thành công');
  } catch (error: any) {
    errorResponse(res, error.message || 'Lỗi khi cập nhật đăng ký', 500, error);
  }
};

export const cancelRegistration = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    if (!req.user) {
      errorResponse(res, 'Vui lòng đăng nhập', 401);
      return;
    }

    const registration = await Registration.findById(id);
    if (!registration) {
      errorResponse(res, 'Không tìm thấy thông tin đăng ký', 404);
      return;
    }

    if (
      req.user.role !== 'admin' &&
      registration.userId.toString() !== req.user._id.toString()
    ) {
      errorResponse(res, 'Bạn không có quyền hủy đơn đăng ký này', 403);
      return;
    }

    if (registration.donationStatus === 'cancelled') {
      successResponse(res, null, 'Đơn đăng ký đã được hủy'); return;
    }

    if (registration.donationStatus === 'donated' || registration.checkIn?.status === 'checked_in') {
      errorResponse(res, 'Không thể hủy đơn đăng ký đã được điểm danh hoặc tiếp nhận tại sự kiện', 400);
      return;
    }

    const cancelled = await Registration.findOneAndUpdate({
      _id: id, __v: registration.__v, donationStatus: { $nin: ['cancelled', 'donated'] },
      'checkIn.status': { $ne: 'checked_in' },
    }, { $set: { donationStatus: 'cancelled' }, $inc: { __v: 1 } }, { new: true });
    if (!cancelled) {
      errorResponse(res, 'Đơn vừa được tiếp nhận hoặc thay đổi. Vui lòng tải lại.', 409); return;
    }
    if (cancelled) await BloodDonationEvent.updateOne({ _id: registration.eventId, currentParticipants: { $gt: 0 } }, {
      $inc: { currentParticipants: -1 },
    });

    successResponse(res, null, 'Hủy đăng ký hiến máu thành công');
  } catch (error: any) {
    errorResponse(res, error.message || 'Lỗi khi hủy đăng ký', 500, error);
  }
};
