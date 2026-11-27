import mongoose from 'mongoose';

/**
 * ScanResearchWithdrawal
 * Exclusion list checked by every research dataset export run (Build Plan Slide 35).
 */
const scanResearchWithdrawalSchema = new mongoose.Schema(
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
    researchCode: {
      type: String,
      index: true,
    },
    scope: {
      type: String,
      enum: ['single_case', 'all_patient_cases'],
      default: 'all_patient_cases',
    },
    reason: {
      type: String,
      default: '',
    },
    withdrawnBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    withdrawnAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    researchFilesDeletedCount: {
      type: Number,
      default: 0,
    },
    priorUseNoticeShown: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

const ScanResearchWithdrawal =
  mongoose.models.ScanResearchWithdrawal ||
  mongoose.model('ScanResearchWithdrawal', scanResearchWithdrawalSchema);
export default ScanResearchWithdrawal;
