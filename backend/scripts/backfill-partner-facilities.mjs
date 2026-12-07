// Creates the `hospitals` record for every existing partner that has none (all partner types), using the same
// rules as registration / admin approval (services/partnerFacility.service.js).
//   node scripts/backfill-partner-facilities.mjs            -> dry run, writes nothing
//   node scripts/backfill-partner-facilities.mjs --confirm  -> writes to the database named by MONGO_URI
import 'dotenv/config';
import mongoose from 'mongoose';
import Partner from '../models/Partner.js';
import Hospital from '../models/Hospital.js';
import { syncPartnerFacility } from '../services/partnerFacility.service.js';

const confirm = process.argv.includes('--confirm');
await mongoose.connect(process.env.MONGO_URI);
console.log(`Database: ${mongoose.connection.name} (${confirm ? 'WRITE' : 'dry run'})`);
let missing = 0;
for (const partner of await Partner.find({})) {
  if (await Hospital.exists({ partner: partner._id })) continue;
  missing += 1;
  console.log(`${confirm ? 'creating' : 'would create'}  ${partner.partnerType.padEnd(9)} ${partner.clinicName} [${partner.verificationStatus}]`);
  if (confirm) await syncPartnerFacility(partner);
}
console.log(missing ? `${missing} partner(s) without a facility record.` : 'Every partner already has a facility record.');
await mongoose.disconnect();
