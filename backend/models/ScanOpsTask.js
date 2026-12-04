import mongoose from 'mongoose';

/**
 * ScanOpsTask
 * Operational tasks: centre viewer-only links needing manual download, SLA breach alerts,
 * identity mismatch follow-ups, and QA remediation.
 */
const scanOpsTaskSchema = new mongoose.Schema(
  {
    case: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ScanCase',
      required: true,
      index: true,
    },
    taskType: {
      type: String,
      enum: [
        'centre_link_manual_download',
        'identity_mismatch_followup',
        'sla_breach_reassignment',
        'major_difference_escalation',
        'leak_remediation',
      ],
      required: true,
      index: true,
    },
    priority: {
      type: String,
      enum: ['normal', 'high', 'urgent'],
      default: 'normal',
      index: true,
    },
    status: {
      type: String,
      enum: ['open', 'in_progress', 'completed', 'cancelled'],
      default: 'open',
      index: true,
    },
    title: { type: String, required: true },
    details: { type: String, default: '' },
    sourceUrl: { type: String, default: '' },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    resolutionNote: { type: String, default: '' },
    resolvedAt: { type: Date },
  },
  { timestamps: true }
);

const ScanOpsTask =
  mongoose.models.ScanOpsTask || mongoose.model('ScanOpsTask', scanOpsTaskSchema);
export default ScanOpsTask;
