import mongoose from 'mongoose';

/**
 * ScanSpotCheck
 * Weekly QA spot-checks on cleaned Copy 2 & Copy 3 files (Build Plan Step 11).
 */
const scanSpotCheckSchema = new mongoose.Schema(
  {
    weekLabel: {
      type: String,
      required: true,
      index: true,
    },
    case: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ScanCase',
      required: true,
      index: true,
    },
    scanItem: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ScanItem',
      required: true,
    },
    copyType: {
      type: String,
      enum: ['radiologist', 'research'],
      required: true,
    },
    sampledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    status: {
      type: String,
      enum: ['pending', 'passed', 'leak_found', 'recleaned_verified'],
      default: 'pending',
      index: true,
    },
    checks: {
      zeroDirectIdentifiers: { type: Boolean, default: true },
      burntInTextRedacted: { type: Boolean, default: true },
      lrMarkersVisible: { type: Boolean, default: true },
      privateTagsCompliant: { type: Boolean, default: true },
      faceRemovedIfHeadResearch: { type: Boolean, default: true },
      brainIntactAfterDeface: { type: Boolean, default: true },
    },
    leakFound: { type: Boolean, default: false, index: true },
    leakSeverity: {
      type: String,
      enum: ['none', 'low', 'medium', 'high', 'critical'],
      default: 'none',
    },
    leakDetails: { type: String, default: '' },
    remediationAction: { type: String, default: '' },
    reportableCertInIncident: { type: Boolean, default: false },
    reviewedAt: { type: Date },
  },
  { timestamps: true }
);

const ScanSpotCheck =
  mongoose.models.ScanSpotCheck || mongoose.model('ScanSpotCheck', scanSpotCheckSchema);
export default ScanSpotCheck;
