import mongoose from 'mongoose';

const scanCaseSchema = new mongoose.Schema(
  {
    caseNo: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    bookedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    actingFor: {
      isActingForOther: { type: Boolean, default: false },
      relationship: { type: String, default: 'self' }, // 'self', 'parent', 'child', 'spouse', 'other'
      patientName: { type: String },
      patientAge: { type: Number },
      patientGender: { type: String, enum: ['Male', 'Female', 'Other', ''] },
    },
    reason: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      enum: [
        'created',
        'uploading',
        'uploaded',
        'rejected',
        'detected',
        'unroutable',
        'needs_more',
        'quoted',
        'paid',
        'expired',
        'preparing',
        'prep_failed',
        'ready',
        'ai_running',
        'ai_done',
        'ai_failed',
        'in_review',
        'signed',
        'delivered',
      ],
      default: 'created',
      index: true,
    },
    urgent: {
      type: Boolean,
      default: false,
      index: true,
    },
    refunded: {
      type: Boolean,
      default: false,
    },
    dueAt: {
      type: Date,
    },
    consentRefs: [
      {
        consentType: { type: String, required: true }, // e.g. 'scan_review', 'abha_share', 'research_anonymized'
        agreed: { type: Boolean, default: true },
        consentedAt: { type: Date, default: Date.now },
        ipAddress: { type: String },
      },
    ],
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

// Helper method to generate standard case number (OS-XXXXX)
scanCaseSchema.statics.generateCaseNo = async function () {
  const count = await this.countDocuments();
  const randomSuffix = Math.floor(1000 + Math.random() * 9000);
  return `OS-${20000 + count + 1}-${randomSuffix}`;
};

const ScanCase = mongoose.model('ScanCase', scanCaseSchema);
export default ScanCase;
