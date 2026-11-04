import { Registration } from '../models/Registration';
import { BloodDonationEvent } from '../models/BloodDonationEvent';

/** Reconcile legacy counters once, before this server begins accepting requests. */
export async function reconcileEventCounters(): Promise<void> {
  const events = await BloodDonationEvent.find().select('_id').lean();
  for (const event of events) {
    const [participants, donated] = await Promise.all([
      Registration.countDocuments({ eventId: event._id, donationStatus: { $ne: 'cancelled' } }),
      Registration.countDocuments({ eventId: event._id, donationStatus: 'donated' }),
    ]);
    await BloodDonationEvent.updateOne({ _id: event._id }, { $set: { currentParticipants: participants, collectedBloodUnits: donated } });
  }
}
