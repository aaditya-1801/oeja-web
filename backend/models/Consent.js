import mongoose from 'mongoose';

const consentSchema = new mongoose.Schema(
  {
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    case: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ScanCase',
      index: true,
    },
    purpose: {
      type: String,
      enum: ['scan_review', 'abha_share', 'research_anonymized'],
      required: true,
    },
    granted: {
      type: Boolean,
      default: true,
    },
    ipAddress: {
      type: String,
    },
    userAgent: {
      type: String,
    },
    consentedAt: {
      type: Date,
      default: Date.now,
    },
    withdrawnAt: {
      type: Date,
    },
  },
  { timestamps: true }
);

const Consent = mongoose.model('Consent', consentSchema);
export default Consent;
