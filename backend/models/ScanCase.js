import crypto from 'crypto';
import mongoose from 'mongoose';
import {
  OEJA_SCAN_CASE_STATUSES,
  OEJA_SCAN_UPLOAD_CHANNELS,
} from '../constants/oejaScan.js';

const scanCaseSchema = new mongoose.Schema(
  {
    caseNo: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    // Step 5: Cryptographically random Oeja codes (NEVER derived from name, phone, DOB, or Aadhaar)
    oejaCode: {
      type: String,
      unique: true,
      sparse: true,
      index: true,
    },
    researchCode: {
      type: String,
      unique: true,
      sparse: true,
      index: true,
    },
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    clientRequestId: { type: String },
    submissionLeaseUntil: Date,
    // Held while an upload-complete request is starting processing, so repeats cannot start it twice.
    uploadCompletionLeaseUntil: Date,
    expectedModality: String,
    patientProfile: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      index: true,
    },
    bookedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    actingFor: {
      isActingForOther: { type: Boolean, default: false },
      relationship: { type: String, default: 'self' }, // 'self', 'parent', 'child', 'spouse', 'guardian', 'other'
      patientName: { type: String },
      patientAge: { type: Number },
      patientGender: { type: String, enum: ['Male', 'Female', 'Other', ''] },
      isMinor: { type: Boolean, default: false },
    },
    // Step 1: 3 structured intake questions & symptoms
    reason: {
      type: String,
      trim: true,
      default: '',
    },
    intakeAnswers: {
      q1Symptoms: { type: String, trim: true, default: '' },
      q2History: { type: String, trim: true, default: '' },
      q3Question: { type: String, trim: true, default: '' },
      language: { type: String, enum: ['en', 'hi'], default: 'en' },
    },
    // Step 2: Upload channel & centre link tracking
    uploadChannel: {
      type: String,
      enum: OEJA_SCAN_UPLOAD_CHANNELS,
      default: 'phone_file',
    },
    centreLink: {
      url: { type: String, trim: true, default: '' },
      centreName: { type: String, trim: true, default: '' },
      linkType: {
        type: String,
        enum: ['none', 'direct_dicom', 'viewer_only_ops_task', 'downloaded'],
        default: 'none',
      },
      opsTaskId: { type: mongoose.Schema.Types.ObjectId, ref: 'ScanOpsTask' },
    },
    filmPhotoWarningAccepted: {
      type: Boolean,
      default: false,
    },
    uploadPackageChecksum: {
      type: String,
      default: '',
    },
    status: {
      type: String,
      enum: OEJA_SCAN_CASE_STATUSES,
      default: 'started',
      index: true,
    },
    // Step 1 & Step 4: Turnaround tier & red-flag triage
    turnaroundTier: {
      type: String,
      enum: ['normal_24h', 'urgent_1h'],
      default: 'normal_24h',
    },
    urgent: {
      type: Boolean,
      default: false,
      index: true,
    },
    redFlagTriage: {
      triggered: { type: Boolean, default: false },
      matchedKeywords: [{ type: String }],
      call108Shown: { type: Boolean, default: false },
      familyAlertedAt: { type: Date },
      evaluatedAt: { type: Date },
    },
    // Step 4: Pre-clean identity match check
    identityCheck: {
      status: {
        type: String,
        enum: ['pending', 'matched', 'mismatch_paused', 'confirmed_by_patient', 'not_applicable'],
        default: 'pending',
      },
      score: { type: Number, default: 1 },
      extractedName: { type: String, default: '' },
      extractedAge: { type: String, default: '' },
      extractedSex: { type: String, default: '' },
      mismatchReasons: [{ type: String }],
      confirmedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      confirmedAt: { type: Date },
      confirmationNote: { type: String, default: '' },
    },
    // Step 4: Safety & PCPNDT verification summary
    safetyCheck: {
      virusScanStatus: { type: String, enum: ['pending', 'clean', 'infected'], default: 'pending' },
      virusScannerEngine: { type: String, default: 'clamav-adapter' },
      dicomValid: { type: Boolean, default: true },
      pcpndtBlocked: { type: Boolean, default: false },
      detectedModality: { type: String, default: '' },
      detectedBodyPart: { type: String, default: '' },
      checkedAt: { type: Date },
    },
    // Step 5 & 6: Three-copy preparation & leak-check status
    copies: {
      clinicalReady: { type: Boolean, default: false },
      radiologistReady: { type: Boolean, default: false },
      researchReady: { type: Boolean, default: false },
      leakCheckPassed: { type: Boolean, default: false },
      leakCheckIssues: [{ type: String }],
      cleanedAt: { type: Date },
      radiologistCopyDeleteAt: { type: Date, index: true },
      radiologistCopyDeletedAt: { type: Date },
      researchCopyDeletedAt: { type: Date },
    },
    // Step 8: Radiologist assignment & SLA auto-reassignment
    assignedRadiologist: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      index: true,
    },
    assignedAt: { type: Date },
    reassignmentCount: { type: Number, default: 0 },
    reassignmentHistory: [
      {
        fromRadiologist: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        toRadiologist: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        reason: { type: String },
        reassignedAt: { type: Date, default: Date.now },
      },
    ],
    // Step 9: Centre report presence & blind-read / comparison status
    hasCentreReport: { type: Boolean, default: false },
    centreComparisonStatus: {
      type: String,
      enum: ['not_applicable', 'locked_blind_read', 'pending_comparison', 'agrees', 'small_difference', 'major_difference'],
      default: 'locked_blind_read',
    },
    clinicalLeadReview: {
      required: { type: Boolean, default: false },
      status: { type: String, enum: ['not_required', 'pending', 'approved', 'amended'], default: 'not_required' },
      reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      reviewedAt: { type: Date },
      notes: { type: String, default: '' },
    },
    // Payment hold -> capture / auto-refund (Step 1 & Step 10)
    paymentHold: {
      status: {
        type: String,
        enum: ['none', 'order_created', 'authorized_hold', 'captured', 'refunded', 'release_pending', 'released', 'refund_pending'],
        default: 'none',
      },
      provider: { type: String, enum: ['razorpay'] },
      orderLeaseUntil: Date,
      refundId: String,
      amountInr: { type: Number, default: 0 },
      currency: { type: String, default: 'INR' },
      razorpayOrderId: { type: String, default: '' },
      razorpayPaymentId: { type: String, default: '' },
      authorizedAt: { type: Date },
      capturedAt: { type: Date },
      refundedAt: { type: Date },
      refundReason: { type: String, default: '' },
    },
    demoPayment: {
      method: { type: String, enum: ['upi', 'card', 'netbanking'] },
      amount: Number,
      completedAt: Date,
    },
    refunded: {
      type: Boolean,
      default: false,
    },
    dueAt: {
      type: Date,
      index: true,
    },
    // Step 3: Consent snapshots on case (full records also in Consent collection)
    consentRefs: [
      {
        consentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Consent' },
        consentType: { type: String, required: true },
        agreed: { type: Boolean, default: false },
        textVersion: { type: String, default: 'v1.0-2026-10' },
        textHash: { type: String, default: '' },
        language: { type: String, default: 'en' },
        consentedAt: { type: Date, default: Date.now },
        ipAddress: { type: String },
      },
    ],
    secondOpinionConsented: { type: Boolean, default: false, index: true },
    researchConsented: { type: Boolean, default: false, index: true },
    abhaConsented: { type: Boolean, default: false },
    paidVaultConsented: { type: Boolean, default: false },
    // Step 1 & 10: Optional ABHA link
    abhaLink: {
      abhaNumber: { type: String, default: '' },
      abhaAddress: { type: String, default: '' },
      verifiedM1: { type: Boolean, default: false },
      linkedM2: { type: Boolean, default: false },
      fhirDiagnosticReportId: { type: String, default: '' },
      revokedAt: { type: Date },
    },
    // Step 7 & Slide 34: Two-layer storage & retention lifecycle
    retention: {
      hotUntil: { type: Date },
      legalRecordArchiveUntil: { type: Date },
      storageTier: {
        type: String,
        enum: ['standard_hot', 'glacier_instant', 'glacier_deep_archive', 'deleted'],
        default: 'standard_hot',
      },
      paidVaultStatus: {
        type: String,
        enum: ['none', 'active', 'grace_period', 'expired_deleted'],
        default: 'none',
      },
      paidVaultGraceUntil: { type: Date },
    },
    // Legacy / quote fields retained for backward compatibility
    quote: {
      price: { type: Number },
      currency: { type: String, default: 'INR' },
      slaMinutes: { type: Number },
      expiresAt: { type: Date },
      serviceName: { type: String },
      serviceCode: { type: String },
      priceItemCode: { type: String },
      breakdown: {
        basePrice: { type: Number },
        urgentSurcharge: { type: Number, default: 0 },
        vaultAddOn: { type: Number, default: 0 },
        tax: { type: Number, default: 0 },
        discount: { type: Number, default: 0 },
      },
    },
    routePlanId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RoutePlan',
    },
    needsMoreDetails: {
      neededSeries: [String],
      reason: String,
      message: String,
    },
    rejectionReason: String,
    prepFailureReason: String,
    vaultRecordId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MedicalRecord',
    },
    careContextRef: String,
    savedToVault: {
      type: Boolean,
      default: false,
    },
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
    },
  },
  { timestamps: true }
);

scanCaseSchema.index({ bookedBy: 1, clientRequestId: 1 }, {
  unique: true, partialFilterExpression: { clientRequestId: { $type: 'string' } },
});

// Helper method to generate standard case number (OS-XXXXX-XXXX)
scanCaseSchema.statics.generateCaseNo = async function () {
  const count = await this.countDocuments();
  const randomSuffix = crypto.randomInt(1000, 9999);
  return `OS-${20000 + count + 1}-${randomSuffix}`;
};

// Step 5: Cryptographically random Oeja code (e.g. OP-7F3K9Q2M) — never derived from PII
scanCaseSchema.statics.generateRandomCode = function (prefix = 'OP') {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const bytes = crypto.randomBytes(8);
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return `${prefix}-${code}`;
};

const ScanCase = mongoose.models.ScanCase || mongoose.model('ScanCase', scanCaseSchema);
export default ScanCase;
