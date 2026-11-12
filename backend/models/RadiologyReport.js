import mongoose from 'mongoose';

const radiologyReportSchema = new mongoose.Schema(
  {
    case: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ScanCase',
      required: true,
      unique: true,
      index: true,
    },
    reviewer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    reviewerName: {
      type: String,
      required: true,
    },
    reviewerDesignation: {
      type: String,
      default: 'Consultant Radiologist',
    },
    reviewerRegistrationNumber: {
      type: String,
      default: 'MCI-RAD-48921',
    },
    clinicalHistory: {
      type: String,
      default: '',
    },
    technique: {
      type: String,
      default: '',
    },
    findings: {
      type: String,
      required: true,
    },
    impression: {
      type: String,
      required: true,
    },
    recommendations: {
      type: String,
      default: '',
    },
    isUrgent: {
      type: Boolean,
      default: false,
      index: true,
    },
    urgentReason: {
      type: String,
    },
    status: {
      type: String,
      enum: ['draft', 'signed'],
      default: 'draft',
      index: true,
    },
    signedAt: {
      type: Date,
    },
    digitalSignature: {
      type: String, // Base64 or hash token
    },
    pdfUrl: {
      type: String,
    },
    summaryEnglish: {
      type: String, // Plain language patient-friendly explanation in English
    },
    summaryHindi: {
      type: String, // Plain language patient-friendly explanation in Hindi
    },
    disagreementWithAi: {
      type: Boolean,
      default: false,
    },
    disagreementNotes: {
      type: String,
    },
  },
  { timestamps: true }
);

const RadiologyReport = mongoose.model('RadiologyReport', radiologyReportSchema);
export default RadiologyReport;
