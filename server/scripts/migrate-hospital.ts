import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import connectDB from '../src/config/db';
import { BloodDonationEvent } from '../src/models/BloodDonationEvent';
import { HOSPITAL_NAME } from '../src/config/hospital';

// Read-only by default. --apply backs up organizers before changing them.
async function main() {
  try {
    await connectDB();
    const publicApiIndex = process.argv.indexOf('--public-api');
    if (publicApiIndex !== -1) {
      const api = process.argv[publicApiIndex + 1];
      if (!api || !api.startsWith('https://')) throw new Error('--public-api requires an HTTPS API URL.');
      const publicIds = new Set<string>();
      let totalPages = 1;
      for (let page = 1; page <= totalPages; page++) {
        const response = await fetch(`${api.replace(/\/$/, '')}/events?limit=100&page=${page}`, { signal: AbortSignal.timeout(30_000) });
        if (!response.ok) throw new Error(`Public API verification failed: HTTP ${response.status}.`);
        const payload: any = await response.json();
        if (!payload.success || !Array.isArray(payload.data)) throw new Error('Unexpected public event response.');
        payload.data.forEach((event: any) => publicIds.add(String(event._id)));
        totalPages = Number(payload.pagination?.totalPages || 1);
        if (!Number.isInteger(totalPages) || totalPages < 1) throw new Error('Invalid public event pagination.');
        if (totalPages > 100) throw new Error('Too many event pages to verify safely.');
      }
      const localEvents = await BloodDonationEvent.find().select('_id').lean();
      if (!publicIds.size || publicIds.size !== localEvents.length || localEvents.some(event => !publicIds.has(String(event._id)))) {
        throw new Error('Configured database does not exactly match the public API event IDs. No migration performed.');
      }
      console.log(`Verified configured database against public API: ${publicIds.size} matching events.`);
    }
    const events = await BloodDonationEvent.find({ organizer: { $ne: HOSPITAL_NAME } }).select('_id title organizer').lean();
    console.log(`Legacy organizers: ${events.length}. Target: ${HOSPITAL_NAME}.`);
    if (!process.argv.includes('--apply')) {
      console.log('Preview only. Review the target database, then pass --apply to save a backup and update organizer.'); return;
    }
    if (!events.length) return;
    const backupDir = path.resolve(__dirname, '../.data/migration-backups');
    await fs.mkdir(backupDir, { recursive: true });
    const backup = path.join(backupDir, `organizer-${Date.now()}.json`);
    await fs.writeFile(backup, JSON.stringify(events, null, 2), { flag: 'wx' });
    let changed = 0;
    for (const event of events) {
      const result = await BloodDonationEvent.updateOne({ _id: event._id, organizer: event.organizer ?? { $exists: false } }, { $set: { organizer: HOSPITAL_NAME } }, { runValidators: true });
      changed += result.modifiedCount;
    }
    console.log(`Updated ${changed}/${events.length}. Backup: ${backup}. Locations and medical results preserved.`);
  } finally { await mongoose.disconnect(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
