// Adds SAMPLE hospitals (placeholder names/addresses) so the Rekha screens have data to show during development.
// Real hospitals belong in the Admin portal (POST /api/admin/rekha-hospitals). Safe to re-run: skips names that exist.
//   node scripts/seed-rekha-sample-hospitals.mjs            -> dry run, writes nothing
//   node scripts/seed-rekha-sample-hospitals.mjs --confirm  -> inserts into the database named by MONGO_URI
import 'dotenv/config';
import mongoose from 'mongoose';
import Hospital from '../models/Hospital.js';

const opd = [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, intervals: dayOfWeek === 0 ? [] : [{ start: '09:00', end: '17:00' }] }));
const base = {
  timeZone: 'Asia/Kolkata', rekhaEnabled: true, opdHours: opd,
  departments: ['General OPD', 'Cardiology', 'Orthopaedics', 'Diagnostics'].map((name) => ({ name, enabled: true })),
  bookingConfig: {
    slotIntervalMinutes: 60, defaultSlotCapacity: 3,
    visitDurations: [{ code: 'half_day', label: 'Half day', minutes: 240 }, { code: 'full_day', label: 'Full day', minutes: 480 }],
  },
};
const samples = [
  { name: 'Sample City Hospital (placeholder)', address: { line1: '1 Sample Road', line2: 'Near Sample Chowk', city: 'Pune', state: 'Maharashtra', pinCode: '411001' }, coordinates: [73.8567, 18.5204], gates: ['Gate 1 (Main)', 'Gate 2 (OPD)'] },
  { name: 'Sample Care Institute (placeholder)', address: { line1: '2 Sample Marg', line2: '', city: 'Delhi', state: 'Delhi', pinCode: '110001' }, coordinates: [77.209, 28.6139], gates: ['Main Gate'] },
];

const confirm = process.argv.includes('--confirm');
await mongoose.connect(process.env.MONGO_URI);
console.log(`Database: ${mongoose.connection.name} (${confirm ? 'WRITE' : 'dry run'})`);
for (const { coordinates, ...h } of samples) {
  if (await Hospital.exists({ name: h.name })) { console.log(`exists  ${h.name}`); continue; }
  if (confirm) await Hospital.create({ ...base, ...h, location: { type: 'Point', coordinates } });
  console.log(`${confirm ? 'created' : 'would create'}  ${h.name}`);
}
await mongoose.disconnect();
