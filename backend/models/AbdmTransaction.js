import mongoose from 'mongoose';

const abdmTransactionSchema = new mongoose.Schema(
  {
    requestId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    transactionId: {
      type: String,
      default: '',
      index: true,
    },
    consentRequestId: {
      type: String,
      default: '',
      index: true,
    },
    consentArtefactId: {
      type: String,
      default: '',
      index: true,
    },
    milestone: {
      type: String,
      enum: ['M1', 'M2', 'M3'],
      required: true,
      index: true,
    },
    direction: {
      type: String,
      enum: ['link', 'outbound_hip', 'inbound_hiu'],
      required: true,
    },
    mode: {
      type: String,
      enum: ['sandbox', 'mock'],
      default: 'mock',
    },
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      required: true,
      index: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    abhaNumber: {
      type: String,
      default: '',
    },
    abhaAddress: {
      type: String,
      default: '',
    },
    hiTypes: {
      type: [String],
      default: () => [],
    },
    dateRange: {
      from: { type: Date },
      to: { type: Date },
    },
    status: {
      type: String,
      enum: [
        'initiated',
        'otp_sent',
        'verified',
        'requested',
        'consent_granted',
        'consent_denied',
        'consent_revoked',
        'transferring',
        'completed',
        'failed',
      ],
      default: 'initiated',
      index: true,
    },
    // Ephemeral X25519 keypair metadata for M3 HIU decryption (private key stored only while in-flight)
    ephemeralCrypto: {
      publicKeyBase64: { type: String, default: '' },
      privateKeyBase64: { type: String, default: '' },
      nonceBase64: { type: String, default: '' },
    },
    recordIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'MedicalRecord',
      },
    ],
    remoteHipId: {
      type: String,
      default: '',
    },
    remoteHipName: {
      type: String,
      default: '',
    },
    errorMessage: {
      type: String,
      default: '',
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({}),
    },
    completedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

abdmTransactionSchema.index({ patient: 1, milestone: 1, createdAt: -1 });

const AbdmTransaction =
  mongoose.models.AbdmTransaction ||
  mongoose.model('AbdmTransaction', abdmTransactionSchema);

export default AbdmTransaction;
