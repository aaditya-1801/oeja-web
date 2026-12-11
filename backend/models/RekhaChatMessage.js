import mongoose from 'mongoose';

const qrPaymentSchema = new mongoose.Schema({
  imageKey: String,
  receiptKey: String,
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

const rekhaChatMessageSchema = new mongoose.Schema({
  booking: { type: mongoose.Schema.Types.ObjectId, ref: 'RekhaBooking', required: true, index: true },
  senderUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  senderRole: { type: String, enum: ['Patient', 'Helper', 'Admin', 'System'], required: true },
  senderName: { type: String, trim: true, maxlength: 120, default: '' },
  messageType: {
    type: String,
    enum: ['text', 'slip', 'report', 'receipt', 'qr_payment_request', 'system'],
    default: 'text',
  },
  text: { type: String, trim: true, maxlength: 2000, default: '' },
  requestFingerprint: String,
  attachmentKey: String,
  attachmentUrl: { type: String, trim: true, maxlength: 500, default: '' },
  attachmentName: { type: String, trim: true, maxlength: 200, default: '' },
  attachmentMimeType: { type: String, trim: true, maxlength: 100, default: '' },
  qrPayment: { type: qrPaymentSchema, default: undefined },
  savedToAbha: { type: Boolean, default: false },
  savedMedicalRecordId: { type: mongoose.Schema.Types.ObjectId, ref: 'MedicalRecord', default: null },
}, { timestamps: true });

rekhaChatMessageSchema.index({ booking: 1, createdAt: -1, _id: -1 });

export default mongoose.models.RekhaChatMessage || mongoose.model('RekhaChatMessage', rekhaChatMessageSchema);
