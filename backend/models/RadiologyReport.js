import mongoose from 'mongoose';
import { OEJA_SCAN_COMPARISON_CATEGORIES } from '../constants/oejaScan.js';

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
    reviewerQualification: {
      type: String,
      default: 'MD Radiodiagnosis',
    },
    reviewerDesignation: {
      type: String,
      default: 'Consultant Radiologist',
    },
    reviewerRegistrationNumber: {
      type: String,
      default: '',
    },
    reviewerHprId: {
      type: String,
      default: '',
    },
    partnerOrgName: {
      type: String,
      default: 'Oeja Partner Teleradiology Network',
    },
    templateModality: {
      type: String,
      default: 'CR',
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
    disclaimer: {
      type: String,
      default:
        'Clinical Disclaimer: This second-opinion teleradiology report is based solely on the digital images and intake answers provided. Clinical correlation by your treating physician is mandatory. Call 108 in emergencies.',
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
    // Step 8: OTP sign-off now, Aadhaar eSign later
    signOffMethod: {
      type: String,
      enum: ['otp', 'aadhaar_esign', 'legacy_direct'],
      default: 'otp',
    },
    signOffOtpHash: {
      type: String,
      select: false,
    },
    signOffOtpExpiresAt: {
      type: Date,
      select: false,
    },
    otpVerifiedAt: {
      type: Date,
    },
    signedAt: {
      type: Date,
    },
    digitalSignature: {
      type: String,
    },
    // Step 9: Post-sign blind-first comparison with diagnostic centre report
    blindReadEnforced: {
      type: Boolean,
      default: true,
    },
    centreReportUnlockedAt: {
      type: Date,
    },
    centreComparison: {
      category: {
        type: String,
        enum: [...OEJA_SCAN_COMPARISON_CATEGORIES, ''],
        default: '',
      },
      note: {
        type: String,
        default: '',
      },
      comparedAt: {
        type: Date,
      },
      comparedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    },
    clinicalLeadSignOff: {
      reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      reviewerName: { type: String, default: '' },
      notes: { type: String, default: '' },
      reviewedAt: { type: Date },
      approvedForPatientRelease: { type: Boolean, default: false },
    },
    pdfUrl: {
      type: String,
    },
    pdfStorageKey: {
      type: String,
    },
    summaryEnglish: {
      type: String,
    },
    summaryHindi: {
      type: String,
    },
    // Legacy fields preserved for backward compatibility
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

const RadiologyReport =
  mongoose.models.RadiologyReport || mongoose.model('RadiologyReport', radiologyReportSchema);
export default RadiologyReport;
