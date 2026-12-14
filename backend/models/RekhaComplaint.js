import mongoose from 'mongoose';

const rekhaComplaintSchema = new mongoose.Schema({
  booking: { type: mongoose.Schema.Types.ObjectId, ref: 'RekhaBooking', required: true, index: true },
  helper: { type: mongoose.Schema.Types.ObjectId, ref: 'Helper', default: null },
  filedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  category: {
    type: String,
    enum: ['fake_qr', 'off_app_deal', 'late_arrival', 'misconduct', 'billing_dispute', 'closure_dispute', 'other'],
    required: true,
  },
  severity: { type: String, enum: ['low', 'medium', 'high', 'critical'], default: 'medium' },
  description: { type: String, required: true, trim: true, maxlength: 2000 },
  relatedChatMessage: { type: mongoose.Schema.Types.ObjectId, ref: 'RekhaChatMessage', default: null },
  claimedLossPaise: { type: Number, min: 0, default: 0 },
  // Blueprint Slide 4, 7, 11: Fake QR -> Refund family FIRST, then action on worker!
  refundFirstRequired: { type: Boolean, default: false },
  refundFirstStatus: {
    type: String,
    enum: ['not_applicable', 'pending_ops_refund', 'family_refunded'],
    default: 'not_applicable',
  },
  familyRefundedAt: { type: Date, default: null },
  familyRefundReference: { type: String, trim: true, maxlength: 120, default: '' },
  workerAction: {
    type: String,
    enum: ['none', 'warning', 'penalty_applied', 'suspended'],
    default: 'none',
  },
  workerPenaltyPaise: { type: Number, min: 0, default: 0 },
  status: { type: String, enum: ['open', 'investigating', 'resolved'], default: 'open', index: true },
  opsNotes: { type: String, trim: true, maxlength: 1500, default: '' },
  resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  resolvedAt: { type: Date, default: null },
}, { timestamps: true });

export default mongoose.models.RekhaComplaint || mongoose.model('RekhaComplaint', rekhaComplaintSchema);
