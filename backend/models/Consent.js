import mongoose from 'mongoose';
import { OEJA_SCAN_CONSENT_TYPES } from '../constants/oejaScan.js';
import { VAULT_CONSENT_PURPOSES } from '../constants/vault.js';

const ALL_CONSENT_TYPES = Object.freeze([
  ...new Set([...OEJA_SCAN_CONSENT_TYPES, ...VAULT_CONSENT_PURPOSES]),
]);

const consentSchema = new mongoose.Schema(
  {
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    patientProfile: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      index: true,
    },
    case: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ScanCase',
      index: true,
    },
    purpose: {
      type: String,
      enum: ALL_CONSENT_TYPES,
      required: true,
      index: true,
    },
    granted: {
      type: Boolean,
      required: true,
      default: false,
    },
    // Step 3 DPDP fields: exact text version, hash, language, device, who gave it
    textVersion: {
      type: String,
      default: 'v1.0-2026-10',
    },
    textHash: {
      type: String,
      default: '',
    },
    language: {
      type: String,
      enum: ['en', 'hi'],
      default: 'en',
    },
    device: {
      type: String,
      default: '',
    },
    givenBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    givenByRelationship: {
      type: String,
      default: 'self',
    },
    isMinorOrManaged: {
      type: Boolean,
      default: false,
    },
    researchIrreversibleNoticeAck: {
      type: Boolean,
      default: false,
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
      index: true,
    },
    withdrawalReason: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

consentSchema.index({ patient: 1, purpose: 1, createdAt: -1 });

const Consent = mongoose.models.Consent || mongoose.model('Consent', consentSchema);
export default Consent;
