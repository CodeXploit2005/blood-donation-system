import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../src/app';
import { User } from '../src/models/User';
import { Registration } from '../src/models/Registration';
import { BloodDonationEvent } from '../src/models/BloodDonationEvent';
import { HOSPITAL_NAME } from '../src/config/hospital';

async function main() {
  const mongo = await MongoMemoryServer.create({ binary: { version: '7.0.24' } });
  try { await mongoose.connect(mongo.getUri(), { serverSelectionTimeoutMS: 5000 }); }
  catch (error) { await mongoose.disconnect(); await mongo.stop(); throw error; }
  await Registration.init();
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as any).port}/api`;
  async function request(path: string, method = 'GET', token = '', body?: any) {
    const response = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, ...(body && { body: JSON.stringify(body) }) });
    return { status: response.status, body: await response.json() as any };
  }
  try {
    const health = await request('/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.hospital, HOSPITAL_NAME);
    assert.equal(health.body.database, 'connected');
    const tokens: Record<string, string> = {};
    for (const role of ['admin', 'staff', 'user', 'other']) {
      await User.create({ fullName: `Demo ${role}`, email: `${role}@example.com`, phone: '0912345678', password: 'Test@123456', role: role === 'other' ? 'user' : role });
      const login = await request('/auth/login', 'POST', '', { email: `${role}@example.com`, password: 'Test@123456' });
      assert.equal(login.status, 200); tokens[role] = login.body.data.token;
    }
    const eventBody = { title: 'Đợt kiểm thử Bệnh viện Quận 4', description: 'Dữ liệu kiểm thử tách biệt', location: HOSPITAL_NAME, addressDetails: 'Điểm tiếp nhận thử nghiệm', startDate: new Date(Date.now() - 3600000).toISOString(), endDate: new Date(Date.now() + 86400000).toISOString(), maxParticipants: 1, status: 'open', statusMode: 'manual' };
    assert.equal((await request('/events', 'POST', tokens.admin, { ...eventBody, organizer: 'Bệnh viện khác' })).status, 422);
    const created = await request('/events', 'POST', tokens.admin, eventBody);
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const eventId = created.body.data._id;
    assert.equal(created.body.data.organizer, HOSPITAL_NAME);
    assert.equal((await request(`/events/${eventId}`, 'PUT', tokens.admin, { organizer: 'Bệnh viện khác' })).status, 422);
    assert.equal((await request(`/events/${eventId}`, 'PUT', tokens.staff, { title: 'Không được sửa' })).status, 403);
    const form = { eventId, fullName: 'Người hiến kiểm thử', email: 'user@example.com', phone: '0912345678', dateOfBirth: '1990-01-01', gender: 'male', bloodType: 'O+', weight: 55, agreeTerms: true, healthInfo: {} };
    const parallel = await Promise.all(['user', 'other'].map(role => request('/registrations', 'POST', tokens[role], form)));
    assert.equal(parallel.filter(r => r.status === 201).length, 1, JSON.stringify(parallel));
    assert.equal(await Registration.countDocuments({ eventId }), 1);
    assert.equal((await BloodDonationEvent.findById(eventId))!.currentParticipants, 1);
    const owner = parallel[0].status === 201 ? 'user' : 'other';
    const stranger = owner === 'user' ? 'other' : 'user';
    const registration = parallel.find(r => r.status === 201)!.body.data.registration;
    const id = registration._id;
    assert.equal((await request(`/registrations/${id}`, 'GET', tokens[stranger])).status, 403);
    await Promise.all([request(`/registrations/${id}`, 'DELETE', tokens[owner]), request(`/registrations/${id}`, 'DELETE', tokens[owner])]);
    assert.equal((await BloodDonationEvent.findById(eventId))!.currentParticipants, 0);
    const restored = await request('/registrations', 'POST', tokens[owner], form);
    assert.equal(restored.status, 201, JSON.stringify(restored.body));
    assert.equal(restored.body.data.registration._id, id);
    const donation = { donationStatus: 'donated', donationVolume: 350, confirmedBloodType: 'O+' };
    assert.equal((await request(`/registrations/${id}`, 'PUT', tokens.admin, donation)).status, 422);
    const qr = restored.body.data.registration.qrCode;
    const qrData = `${qr.code}:${qr.token.substring(0, 16)}`;
    assert.equal((await request('/checkin', 'POST', tokens.admin, { qrData, eventId, action: 'presence' })).status, 403);
    assert.equal((await request('/checkin', 'POST', tokens.staff, { qrData, eventId, action: 'presence' })).status, 200);
    const beforeMedical = await request(`/reports/event/${eventId}`, 'GET', tokens.admin);
    assert.equal(beforeMedical.body.data.funnel.screenedEligible, 0);
    assert.equal((await request(`/registrations/${id}`, 'PUT', tokens.admin, donation)).status, 422);
    assert.equal((await request(`/registrations/${id}`, 'DELETE', tokens[owner])).status, 400);
    assert.equal((await request(`/registrations/${id}`, 'PUT', tokens.staff, { donationStatus: 'screened_ineligible', screeningResult: { doctorConclusion: 'deferred', notes: 'Tạm hoãn' } })).status, 200);
    assert.equal((await request(`/registrations/${id}`, 'PUT', tokens.admin, donation)).status, 422);
    assert.equal((await request(`/registrations/${id}`, 'PUT', tokens.staff, { donationStatus: 'screened_eligible', screeningResult: { doctorConclusion: 'eligible', notes: 'Kết quả khám trực tiếp' } })).status, 200);
    const afterMedical = await request(`/reports/event/${eventId}`, 'GET', tokens.admin);
    assert.equal(afterMedical.body.data.funnel.screenedEligible, 1);
    const results = await Promise.all([request(`/registrations/${id}`, 'PUT', tokens.admin, donation), request(`/registrations/${id}`, 'PUT', tokens.admin, donation)]);
    assert.ok(results.some(r => r.status === 200));
    assert.equal(await Registration.countDocuments({ eventId, donationStatus: 'donated' }), 1);
    assert.equal((await BloodDonationEvent.findById(eventId))!.collectedBloodUnits, 1);
    assert.equal((await request(`/registrations/${id}`, 'PUT', tokens.admin, { ...donation, donationVolume: 450 })).status, 422);
    assert.equal((await request(`/registrations/${id}`, 'PUT', tokens.admin, { ...donation, donationVolume: 450, reason: 'Đối chiếu phiếu kết quả' })).status, 200);
    const mine = await request('/registrations/my', 'GET', tokens[owner]);
    assert.equal(mine.body.data[0].donationVolume, 450);
    const saved = await Registration.findById(id).lean();
    assert.deepEqual(saved?.resultHistory.map(entry => entry.reason), [
      'Khám trực tiếp: Tạm hoãn', 'Khám trực tiếp: Đủ điều kiện',
      'Ghi nhận kết quả lần đầu', 'Đối chiếu phiếu kết quả',
    ]);
    const report = await request(`/reports/event/${eventId}`, 'GET', tokens.admin);
    assert.equal(report.body.data.totalVolumeMl, 450);
    assert.equal((await request(`/reports/event/${eventId}`, 'GET', tokens.staff)).status, 403);
    console.log('PASS: HTTP auth/roles; fixed hospital; capacity concurrency; repeated cancellation; re-registration; private history; QR presence; medical conclusion; result corrections; report synchronization.');
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await mongoose.disconnect(); await mongo.stop();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
