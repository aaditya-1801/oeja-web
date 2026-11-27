import mongoose from 'mongoose';

/**
 * ScanComplaint
 * Patient / family complaints & Grievance Officer / CERT-In 6-hour incident tracker (Step 11).
 */
const scanComplaintSchema = new mongoose.Schema(
  {
    ticketNo: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    case: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ScanCase',
      index: true,
    },
    raisedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    category: {
      type: String,
      enum: [
        'report_quality',
        'turnaround_delay',
        'billing_refund',
        'privacy_consent',
        'data_leak_suspected',
        'major_discrepancy_followup',
        'other',
      ],
      required: true,
    },
    severity: {
      type: String,
      enum: ['low', 'medium', 'high', 'critical'],
      default: 'medium',
      index: true,
    },
    subject: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['open', 'in_progress', 'escalated_grievance', 'resolved', 'closed'],
      default: 'open',
      index: true,
    },
    // CERT-In 6-hour mandatory reporting tracker for security/privacy incidents
    certInReportable: { type: Boolean, default: false },
    certInDeadlineAt: { type: Date },
    certInReportedAt: { type: Date },
    certInReferenceId: { type: String, default: '' },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    resolutionNotes: { type: String, default: '' },
    refundTriggered: { type: Boolean, default: false },
    resolvedAt: { type: Date },
  },
  { timestamps: true }
);

const ScanComplaint =
  mongoose.models.ScanComplaint || mongoose.model('ScanComplaint', scanComplaintSchema);
export default ScanComplaint;
