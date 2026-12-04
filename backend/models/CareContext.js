import mongoose from 'mongoose';

const careContextSchema = new mongoose.Schema(
  {
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    patientProfile: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      index: true,
    },
    case: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ScanCase',
      required: false,
      index: true,
    },
    record: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MedicalRecord',
      required: false,
      index: true,
    },
    source: {
      type: String,
      enum: ['scan', 'care', 'upload', 'partner', 'abdm'],
      default: 'scan',
    },
    hiType: {
      type: String,
      default: 'DiagnosticReport',
    },
    careContextReference: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    display: {
      type: String,
      required: true,
    },
    hipId: {
      type: String,
      default: 'IN-HIP-OEJA-01',
    },
    abhaAddress: {
      type: String,
      default: '',
    },
    abhaNumber: {
      type: String,
      default: '',
    },
    abdmMilestone: {
      type: String,
      enum: ['M1', 'M2', 'M3'],
      default: 'M2',
    },
    fhirResourceType: {
      type: String,
      default: 'DiagnosticReport',
    },
    fhirResourceId: {
      type: String,
      default: '',
    },
    fhirBundle: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    linkToken: {
      type: String,
    },
    status: {
      type: String,
      enum: ['linked', 'pending', 'unlinked'],
      default: 'linked',
    },
    linkedAt: {
      type: Date,
      default: Date.now,
    },
    revokedAt: {
      type: Date,
    },
    // Per-view patient approval log when an external doctor requests to view via ABHA
    doctorViewApprovals: [
      {
        doctorName: { type: String },
        doctorHprId: { type: String },
        requestedAt: { type: Date, default: Date.now },
        status: { type: String, enum: ['pending', 'approved', 'denied'], default: 'pending' },
        decidedAt: { type: Date },
      },
    ],
  },
  { timestamps: true }
);

const CareContext = mongoose.models.CareContext || mongoose.model('CareContext', careContextSchema);
export default CareContext;
