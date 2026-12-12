// Creates missing facility records and repairs Rekha activation for approved hospital/clinic partners.
//   node scripts/backfill-partner-facilities.mjs            -> dry run, writes nothing
//   node scripts/backfill-partner-facilities.mjs --confirm  -> writes to the database named by MONGO_URI
//   Add --rekha-only to limit the repair to approved hospital and clinic partners.
import 'dotenv/config';
import mongoose from 'mongoose';
import Partner from '../models/Partner.js';
import Hospital from '../models/Hospital.js';
import { needsRekhaApprovalSync, syncPartnerFacility } from '../services/partnerFacility.service.js';

const confirm = process.argv.includes('--confirm');
const rekhaOnly = process.argv.includes('--rekha-only');
await mongoose.connect(process.env.MONGO_URI, { autoIndex: false, autoCreate: false });
console.log(`Database: ${mongoose.connection.name} (${confirm ? 'WRITE' : 'dry run'})`);
const filter = rekhaOnly ? { partnerType: { $in: ['Hospital', 'Clinic'] }, verificationStatus: 'Fully Operational', isVerified: true } : {};
let missing = 0;
let pendingActivation = 0;
let failed = 0;
for await (const partner of Partner.find(filter).cursor()) {
  const facility = await Hospital.findOne({ partner: partner._id }).select('rekhaEnabled bookingActivitySeq auditOutbox').lean();
  if (!facility) {
    missing += 1;
    console.log(`${confirm ? 'Creating' : 'Would create'} facility for ${partner.clinicName} [${partner.verificationStatus}]`);
  } else if (await needsRekhaApprovalSync(partner, facility)) {
    pendingActivation += 1;
    console.log(`${confirm ? 'Enabling' : 'Would enable'} Rekha for ${partner.clinicName}`);
  } else {
    continue;
  }
  if (confirm && !(await syncPartnerFacility(partner))) failed += 1;
}
console.log(`${missing} missing facility record(s), ${pendingActivation} approved facility record(s) eligible for Rekha activation.`);
if (failed) {
  console.error(`${failed} facility sync(s) failed. See the errors above.`);
  process.exitCode = 1;
}
await mongoose.disconnect();
