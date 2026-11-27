import mongoose from 'mongoose';

//  a patient's verified ABHA. Replaces the old Patient.abhaNumber field.
// Rows are never deleted; unlinking sets status = 'unlinked' so history stays auditable.
const abhaLinkSchema = new mongoose.Schema(
  {
    patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    abhaNumber: { type: String, trim: true }, // "91-1234-5678-9012"
    abhaAddress: { type: String, trim: true, lowercase: true }, // "name@sbx"
    nameOnAbha: { type: String, trim: true, maxlength: 200 },
    yearOfBirth: { type: Number },
    gender: { type: String, trim: true, maxlength: 10 },
    status: { type: String, enum: ['linked', 'unlinked'], default: 'linked', index: true },
    linkedAt: { type: Date, default: Date.now },
    unlinkedAt: { type: Date },
    verification: {
      method: { type: String, enum: ['otp'], default: 'otp' },
      loginHint: { type: String, enum: ['abha-number', 'abha-address'] },
      otpChannel: { type: String, enum: ['mobile', 'aadhaar'] },
      abdmEnv: { type: String, enum: ['mock', 'sandbox', 'production'] },
      nameMatched: { type: Boolean, default: false },
      yearOfBirthMatched: { type: Boolean, default: false },
    },
  },
  { timestamps: true }
);


abhaLinkSchema.index(
  { abhaNumber: 1 },
  { name: 'abha_number_linked_unique', unique: true, partialFilterExpression: { status: 'linked', abhaNumber: { $type: 'string' } } }
);
abhaLinkSchema.index(
  { abhaAddress: 1 },
  { name: 'abha_address_linked_unique', unique: true, partialFilterExpression: { status: 'linked', abhaAddress: { $type: 'string' } } }
);
// One active ABHA per patient.
abhaLinkSchema.index(
  { patient: 1 },
  { name: 'abha_patient_linked_unique', unique: true, partialFilterExpression: { status: 'linked' } }
);

const AbhaLink = mongoose.models.AbhaLink || mongoose.model('AbhaLink', abhaLinkSchema);
export default AbhaLink;
