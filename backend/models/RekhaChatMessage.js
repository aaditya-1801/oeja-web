import mongoose from 'mongoose';

const qrPaymentSchema = new mongoose.Schema({
  qrImageUrl: { type: String, trim: true, maxlength: 500, default: '' },
  upiUri: { type: String, trim: true, maxlength: 1000, default: '' },
  payeeName: { type: String, trim: true, maxlength: 160, required: true },
  payeeVpa: { type: String, trim: true, maxlength: 160, default: '' },
  amountPaise: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  purpose: { type: String, trim: true, maxlength: 200, default: 'Hospital / Lab / Medicine' },
  status: {
    type: String,
    enum: ['pending_approval', 'approved_paid', 'rejected', 'flagged_fake_qr'],
    default: 'pending_approval',
  },
  approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  approvedAt: { type: Date, default: null },
  paidReference: { type: String, trim: true, maxlength: 120, default: '' },
  receiptUrl: { type: String, trim: true, maxlength: 500, default: '' },
  flaggedAt: { type: Date, default: null },
  flagReason: { type: String, trim: true, maxlength: 500, default: '' },
}, { _id: false });

const locationPinSchema = new mongoose.Schema({
  lat: { type: Number, required: true, min: -90, max: 90 },
  lng: { type: Number, required: true, min: -180, max: 180 },
  label: { type: String, trim: true, maxlength: 160, default: 'Pinned Location' },
  addressText: { type: String, trim: true, maxlength: 500, default: '' },
  mapUrl: { type: String, trim: true, maxlength: 500, default: '' },
}, { _id: false });

const callRecordingSchema = new mongoose.Schema({
  callId: { type: String, trim: true, maxlength: 120, required: true },
  callerUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  callerRole: { type: String, enum: ['Patient', 'Helper', 'Admin'], required: true },
  calleeUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  status: {
    type: String,
    enum: ['completed', 'missed', 'declined', 'failed'],
    default: 'completed',
  },
  startedAt: { type: Date, required: true },
  endedAt: { type: Date, default: null },
  durationSeconds: { type: Number, min: 0, default: 0 },
  recordingObjectKey: { type: String, trim: true, maxlength: 500, default: '' },
  recordingMimeType: { type: String, trim: true, maxlength: 100, default: 'audio/webm' },
  recordingSizeBytes: { type: Number, min: 0, default: 0 },
  encryption: {
    algorithm: { type: String, default: 'aes-256-gcm' },
    keyVersion: { type: String, default: 'v1' },
    wrappedDek: { type: String, select: false, default: '' },
    iv: { type: String, select: false, default: '' },
    authTag: { type: String, select: false, default: '' },
    sha256: { type: String, trim: true, maxlength: 128, default: '' },
  },
  consent: {
    callerConsentedAt: { type: Date, default: null },
    calleeConsentedAt: { type: Date, default: null },
    noticeVersion: { type: String, default: 'rekha-voip-audit-v1' },
  },
  retentionUntil: { type: Date, default: null },
  playbackAuditLog: [{
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    role: { type: String, enum: ['Patient', 'Helper', 'Admin'] },
    accessedAt: { type: Date, default: Date.now },
    ip: { type: String, default: '' },
  }],
}, { _id: false });

const helperIdentitySchema = new mongoose.Schema({
  helperId: { type: mongoose.Schema.Types.ObjectId, ref: 'Helper', required: true },
  helperCode: { type: String, trim: true, maxlength: 32, required: true },
  name: { type: String, trim: true, maxlength: 120, required: true },
  photoUrl: { type: String, trim: true, maxlength: 500, default: '' },
  gender: { type: String, trim: true, maxlength: 32, default: '' },
  age: { type: Number, min: 18, max: 120, default: null },
  locality: { type: String, trim: true, maxlength: 120, default: '' },
  city: { type: String, trim: true, maxlength: 100, default: '' },
  kycVerified: { type: Boolean, default: true },
  policeVerified: { type: Boolean, default: true },
  trainingCompleted: { type: Boolean, default: false },
  isOejaHero: { type: Boolean, default: false },
}, { _id: false });

const rekhaChatMessageSchema = new mongoose.Schema({
  booking: { type: mongoose.Schema.Types.ObjectId, ref: 'RekhaBooking', required: true, index: true },
  senderUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  senderRole: { type: String, enum: ['Patient', 'Helper', 'Admin', 'System'], required: true },
  senderName: { type: String, trim: true, maxlength: 120, default: '' },
  messageType: {
    type: String,
    enum: ['text', 'location', 'document', 'slip', 'report', 'receipt', 'qr_payment_request', 'call_recording', 'helper_identity', 'system'],
    default: 'text',
  },
  text: { type: String, trim: true, maxlength: 2000, default: '' },
  locationPin: { type: locationPinSchema, default: undefined },
  callRecording: { type: callRecordingSchema, default: undefined },
  helperIdentity: { type: helperIdentitySchema, default: undefined },
  attachmentUrl: { type: String, trim: true, maxlength: 500, default: '' },
  attachmentFileKey: { type: String, trim: true, maxlength: 500, default: '' },
  attachmentName: { type: String, trim: true, maxlength: 200, default: '' },
  attachmentMimeType: { type: String, trim: true, maxlength: 100, default: '' },
  attachmentSize: { type: Number, min: 0, default: 0 },
  qrPayment: { type: qrPaymentSchema, default: undefined },
  savedToAbha: { type: Boolean, default: false },
  savedToVault: { type: Boolean, default: false },
  savedMedicalRecordId: { type: mongoose.Schema.Types.ObjectId, ref: 'MedicalRecord', default: null },
  auditMeta: {
    ip: { type: String, trim: true, maxlength: 80, default: '' },
    userAgent: { type: String, trim: true, maxlength: 300, default: '' },
    recordedAt: { type: Date, default: () => new Date() },
  },
}, { timestamps: true });

rekhaChatMessageSchema.index({ booking: 1, createdAt: 1 });

export default mongoose.models.RekhaChatMessage || mongoose.model('RekhaChatMessage', rekhaChatMessageSchema);
