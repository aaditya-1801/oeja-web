import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, immutable: true },
  ownerUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  familyUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  canBook: { type: Boolean, required: true, default: false },
  canTrack: { type: Boolean, required: true, default: false },
  canView: { type: Boolean, required: true, default: false },
  grantedAt: { type: Date, required: true, default: Date.now, immutable: true },
  revokedAt: { type: Date, default: null },
}, { timestamps: true, autoIndex: false });

schema.index({ patient: 1, familyUser: 1 }, { unique: true });
schema.index({ familyUser: 1, revokedAt: 1, canBook: 1, canTrack: 1, canView: 1 });
export default mongoose.models.PatientFamilyAccess || mongoose.model('PatientFamilyAccess', schema);
