import mongoose from 'mongoose';

const scanConsentPolicySchema = new mongoose.Schema(
  {
    consentType: {
      type: String,
      enum: ['second_opinion', 'research', 'abha_link', 'paid_vault'],
      required: true,
      index: true,
    },
    version: {
      type: String,
      required: true,
    },
    required: {
      type: Boolean,
      default: false,
    },
    titleEn: { type: String, required: true },
    titleHi: { type: String, required: true },
    shortEn: { type: String, required: true },
    shortHi: { type: String, required: true },
    fullTextEn: { type: String, required: true },
    fullTextHi: { type: String, required: true },
    textHash: { type: String, required: true },
    isActive: { type: Boolean, default: true, index: true },
    approvedBy: { type: String, default: 'Compliance & Legal Lead' },
    effectiveFrom: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

scanConsentPolicySchema.index({ consentType: 1, version: 1 }, { unique: true });

const ScanConsentPolicy =
  mongoose.models.ScanConsentPolicy || mongoose.model('ScanConsentPolicy', scanConsentPolicySchema);
export default ScanConsentPolicy;
