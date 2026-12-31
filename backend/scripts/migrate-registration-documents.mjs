/**
 * Moves existing doctor and partner registration documents from public to authenticated Cloudinary delivery.
 *
 *   node scripts/migrate-registration-documents.mjs            # dry run: reports what would change
 *   node scripts/migrate-registration-documents.mjs --apply    # renames the objects and updates the records
 *
 * For each legacy document whose `url` is a public Cloudinary `upload` URL, the object is renamed in place to
 * type `authenticated` (same public ID, so the old public URL stops working), then the record is updated to
 * hold the object identifier and the public `url` is removed. Re-running is safe: migrated records are skipped.
 * Back up the database and test on a staging Cloudinary account before running with --apply.
 */
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import cloudinary from '../config/cloudinary.js';
import Doctor from '../models/Doctor.js';
import Partner from '../models/Partner.js';
import { parseLegacyCloudinaryUrl } from '../utils/registrationDocuments.js';

dotenv.config();
const apply = process.argv.includes('--apply');

const targets = [
  { model: Doctor, label: 'doctor', keys: ['medicalLicense', 'degreeCertificate', 'governmentIdProof'] },
  { model: Partner, label: 'partner', keys: ['governmentIdProof', 'medicalRegistrationCert'] },
];

if (!process.env.MONGO_URI && !process.env.MONGODB_URI) throw new Error('Set MONGO_URI (or MONGODB_URI) first.');
await mongoose.connect(process.env.MONGO_URI || process.env.MONGODB_URI);

const totals = { migrated: 0, skipped: 0, failed: 0 };
for (const { model, label, keys } of targets) {
  for await (const profile of model.find({}).select('registrationDocuments')) {
    for (const key of keys) {
      const document = profile.registrationDocuments?.[key];
      if (!document?.url || document.deliveryType === 'authenticated') { totals.skipped += 1; continue; }
      const object = parseLegacyCloudinaryUrl(document.url);
      if (!object) { totals.skipped += 1; console.warn(`skip ${label} ${profile._id} ${key}: not a public Cloudinary URL`); continue; }
      console.log(`${apply ? 'migrate' : 'would migrate'} ${label} ${profile._id} ${key} (${object.resourceType})`);
      if (!apply) { totals.migrated += 1; continue; }
      try {
        await cloudinary.uploader.rename(object.publicId, object.publicId, {
          resource_type: object.resourceType, type: 'upload', to_type: 'authenticated', overwrite: false, invalidate: true,
        });
        await model.updateOne({ _id: profile._id }, {
          $set: {
            [`registrationDocuments.${key}.publicId`]: object.publicId,
            [`registrationDocuments.${key}.resourceType`]: object.resourceType,
            [`registrationDocuments.${key}.deliveryType`]: 'authenticated',
            [`registrationDocuments.${key}.format`]: object.format,
          },
          $unset: { [`registrationDocuments.${key}.url`]: '' },
        });
        totals.migrated += 1;
      } catch (error) {
        totals.failed += 1;
        console.error(`failed ${label} ${profile._id} ${key}: ${error.message}`);
      }
    }
  }
}
console.log(JSON.stringify({ mode: apply ? 'apply' : 'dry-run', ...totals }));
await mongoose.disconnect();
process.exitCode = totals.failed ? 1 : 0;
