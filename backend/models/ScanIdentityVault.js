import mongoose from 'mongoose';

/**
 * ScanIdentityVault
 * Isolated code-to-person mapping (Build Plan Step 5).
 * Researchers have ZERO access; every lookup must pass through scanIdentityVault.service.js
 * with an audited reason (and break-glass flag for admin/ops).
 */
const scanIdentityVaultSchema = new mongoose.Schema(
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
      required: true,
      unique: true,
      index: true,
    },
    oejaCode: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    researchCode: {
      type: String,
      unique: true,
      sparse: true,
      index: true,
    },
    // One secret random date-shift offset per patient (days between -365 and -31)
    // Used ONLY for Copy 3 (Research Copy), never exposed to researchers
    dateShiftDays: {
      type: Number,
      required: true,
      immutable: true,
    },
    // Snapshot of clinical identity for PDF re-hydration and break-glass audit
    clinicalIdentitySnapshot: {
      fullName: { type: String, default: '' },
      ageYears: { type: Number },
      sex: { type: String, default: '' },
      phoneMasked: { type: String, default: '' },
      abhaAddress: { type: String, default: '' },
    },
    researchExcluded: {
      type: Boolean,
      default: false,
      index: true,
    },
    researchExcludedAt: {
      type: Date,
    },
  },
  { timestamps: true }
);

const ScanIdentityVault =
  mongoose.models.ScanIdentityVault || mongoose.model('ScanIdentityVault', scanIdentityVaultSchema);
export default ScanIdentityVault;
