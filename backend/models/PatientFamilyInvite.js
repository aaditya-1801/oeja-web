import mongoose from 'mongoose';

// A contact invitation is deliberately separate from an access grant. An
// email match alone must never authorize health records or patient bookings.
const schema = new mongoose.Schema({
  patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, immutable: true },
  ownerUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
  canBook: { type: Boolean, default: false },
  canTrack: { type: Boolean, default: false },
  canView: { type: Boolean, default: false },
}, { timestamps: true });
schema.index({ patient: 1, email: 1 }, { unique: true });
schema.index({ email: 1 });
export default mongoose.models.PatientFamilyInvite || mongoose.model('PatientFamilyInvite', schema);
