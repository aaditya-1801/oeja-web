import mongoose from 'mongoose';

/**
 * Closed allow-list of legal consent operations across OejaSwasthSetu.
 * Keeping this enum in one place prevents drift between Mongoose validation,
 * HTTP boundary checks, and downstream event subscribers.
 */
export const CONSENT_TYPES = [
  'scan_review',
  'vault_keep',
  'abha_share',
  'research',
  'llm_chat',
];

/**
 * Versioned bilingual legal consent text.
 * Whenever legal wording changes, a new document is inserted with an incremented
 * `version` and older versions are marked `isActive: false` (A2) so existing
 * receipts remain linked to the exact version the user signed.
 */
const consentVersionSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      required: true,
      enum: CONSENT_TYPES,
    },
    version: {
      type: Number,
      required: true,
      min: 1,
    },
    textEn: {
      type: String,
      required: true,
    },
    textHi: {
      type: String,
      required: true,
    },
    guardianTextEn: {
      type: String,
      required: true,
    },
    guardianTextHi: {
      type: String,
      required: true,
    },
    // Selects the currently enforceable legal wording without deleting older versions.
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

// Guarantees at most one wording document per (type, version) and speeds up
// latest-version lookups (`sort({ version: -1 })`).
consentVersionSchema.index({ type: 1, version: -1 }, { unique: true });

const ConsentVersion = mongoose.model('ConsentVersion', consentVersionSchema);

export default ConsentVersion;
