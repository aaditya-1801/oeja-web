import mongoose from 'mongoose';

/**
 * ScanDatasetVersionLog
 * Records ethics-approved research dataset exports and excluded withdrawn codes (Slide 35).
 */
const scanDatasetVersionLogSchema = new mongoose.Schema(
  {
    datasetVersion: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    studyTitle: {
      type: String,
      required: true,
    },
    ethicsApprovalRef: {
      type: String,
      required: true,
    },
    exportedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    includedResearchCodes: [{ type: String }],
    excludedWithdrawnCodesCount: { type: Number, default: 0 },
    recordCount: { type: Number, default: 0 },
    notes: { type: String, default: '' },
    exportedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

const ScanDatasetVersionLog =
  mongoose.models.ScanDatasetVersionLog ||
  mongoose.model('ScanDatasetVersionLog', scanDatasetVersionLogSchema);
export default ScanDatasetVersionLog;
