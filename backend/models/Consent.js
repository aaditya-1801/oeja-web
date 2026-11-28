import mongoose from 'mongoose';
import { CONSENT_TYPES } from './ConsentVersion.js';

/**
 * Append-only legal consent receipt ledger.
 *
 * Security & data-integrity rules:
 * - Never overwrite or delete a Consent document on re-grant; always insert a
 *   new immutable receipt so full historical proof is preserved.
 * - On withdrawal, only `withdrawnAt` is updated on the active receipt, keeping
 *   `granted`, `at`, `grantedBy`, and `onBehalf` intact as legal evidence.
 * - Server-side code exclusively derives `patient`, `grantedBy`, `onBehalf`,
 *   `at`, and `ip`.
 */
const consentSchema = new mongoose.Schema({
  patient: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Patient',
    required: true,
  },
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
  granted: {
    type: Boolean,
    required: true,
  },
  grantedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  // True when a guardian or authorized family member grants via X-Acting-For.
  onBehalf: {
    type: Boolean,
    required: true,
    default: false,
  },
  at: {
    type: Date,
    required: true,
    default: Date.now,
  },
  ip: {
    type: String,
    required: true,
  },
  withdrawnAt: {
    type: Date,
    default: null,
  },
});

// Non-unique compound index aligned with `.sort({ at: -1 })` for fast latest-record
// lookup on an append-only ledger. Deliberately NOT unique so re-granting after
// withdrawal appends a new document without triggering E11000 duplicate-key errors.
consentSchema.index({ patient: 1, type: 1, version: -1, at: -1 });

const Consent = mongoose.model('Consent', consentSchema);

export default Consent;
