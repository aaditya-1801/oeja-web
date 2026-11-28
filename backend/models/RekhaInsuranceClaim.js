import mongoose from 'mongoose';

const rekhaInsuranceClaimSchema = new mongoose.Schema({
  booking: { type: mongoose.Schema.Types.ObjectId, ref: 'RekhaBooking', required: true, index: true },
  helper: { type: mongoose.Schema.Types.ObjectId, ref: 'Helper', default: null },
  filedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  filedByRole: { type: String, enum: ['Patient', 'Helper', 'Admin'], required: true },
  coverType: {
    type: String,
    enum: ['worker_accident', 'patient_liability', 'trip_damage'],
    required: true,
  },
  policyReference: { type: String, trim: true, maxlength: 120, default: '' },
  incidentDescription: { type: String, required: true, trim: true, maxlength: 2000 },
  incidentOccurredAt: { type: Date, default: Date.now },
  photoUrls: { type: [{ type: String, trim: true, maxlength: 500 }], default: [] },
  hospitalPaperUrls: { type: [{ type: String, trim: true, maxlength: 500 }], default: [] },
  estimatedClaimPaise: { type: Number, min: 0, default: 0 },
  status: {
    type: String,
    enum: ['submitted', 'under_review', 'insurer_filed', 'settled', 'rejected'],
    default: 'submitted',
    index: true,
  },
  insurerClaimRef: { type: String, trim: true, maxlength: 120, default: '' },
  opsNotes: { type: String, trim: true, maxlength: 1500, default: '' },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  resolvedAt: { type: Date, default: null },
}, { timestamps: true });

export default mongoose.models.RekhaInsuranceClaim || mongoose.model('RekhaInsuranceClaim', rekhaInsuranceClaimSchema);
