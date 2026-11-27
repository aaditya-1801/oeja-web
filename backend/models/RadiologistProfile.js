import mongoose from 'mongoose';

/**
 * RadiologistProfile
 * Verified partner radiologist credentials (Build Plan Step 8: MD/DNB or DMRD,
 * NMC / state registration, ABDM HPR, copy-2-only India-only contract, Clinical Lead flag).
 */
const radiologistProfileSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    qualification: {
      type: String,
      enum: ['MD Radiodiagnosis', 'DNB Radiodiagnosis', 'DMRD', 'MD / DNB Radiology'],
      required: true,
    },
    nmcRegistrationNumber: {
      type: String,
      required: true,
      trim: true,
    },
    stateMedicalCouncil: {
      type: String,
      default: 'Delhi Medical Council',
    },
    abdmHprId: {
      type: String,
      trim: true,
      default: '',
    },
    partnerOrgName: {
      type: String,
      default: 'Oeja Partner Teleradiology Network',
    },
    modalitiesApproved: {
      type: [String],
      default: ['CR', 'DX', 'CT', 'MR'],
    },
    verificationStatus: {
      type: String,
      enum: ['pending', 'verified', 'suspended'],
      default: 'pending',
      index: true,
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    verifiedAt: { type: Date },
    // Partner contract compliance flags (Slide 26)
    contractTermsAccepted: {
      copy2Only: { type: Boolean, default: true },
      noDataReuse: { type: Boolean, default: true },
      deleteAfterReporting: { type: Boolean, default: true },
      indiaOnlyAccess: { type: Boolean, default: true },
      signedAt: { type: Date, default: Date.now },
    },
    isClinicalLead: {
      type: Boolean,
      default: false,
      index: true,
    },
    isAvailable: {
      type: Boolean,
      default: true,
      index: true,
    },
    maxConcurrentCases: {
      type: Number,
      default: 10,
    },
    calibrationCompleted: {
      type: Boolean,
      default: false,
    },
    signedReportsCount: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

const RadiologistProfile =
  mongoose.models.RadiologistProfile ||
  mongoose.model('RadiologistProfile', radiologistProfileSchema);
export default RadiologistProfile;
