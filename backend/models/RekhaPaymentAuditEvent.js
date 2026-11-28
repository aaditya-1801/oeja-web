import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  payment: { type: mongoose.Schema.Types.ObjectId, ref: 'RekhaPayment', required: true, immutable: true },
  booking: { type: mongoose.Schema.Types.ObjectId, ref: 'RekhaBooking', required: true, immutable: true },
  action: { type: String, enum: ['LATE_CAPTURE_REFUND_DETERMINED', 'ASSIGNMENT_EXHAUSTED_REFUND_DETERMINED', 'CANCELLATION_REFUND_DETERMINED'], required: true, immutable: true },
  sourceEventId: { type: mongoose.Schema.Types.ObjectId, ref: 'WebhookEvent', default: null, immutable: true },
  requestId: { type: String, required: true, maxlength: 128, immutable: true },
  bookingStateAtDetermination: { type: String, required: true, maxlength: 40, immutable: true },
  amountPaise: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
  occurredAt: { type: Date, required: true, default: Date.now, immutable: true },
}, { timestamps: false, versionKey: false, strict: 'throw', autoIndex: false });

schema.index({ payment: 1, action: 1 }, { unique: true, name: 'uq_rekha_payment_audit_action' });
schema.pre('save', function appendOnly() { if (!this.isNew) throw new Error('Rekha payment audit events are append-only.'); });
for (const operation of ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace', 'deleteOne', 'deleteMany', 'findOneAndDelete']) {
  schema.pre(operation, function appendOnly() { throw new Error('Rekha payment audit events are append-only.'); });
}
schema.pre('bulkWrite', function appendOnly() { throw new Error('Rekha payment audit events are append-only.'); });
export default mongoose.models.RekhaPaymentAuditEvent || mongoose.model('RekhaPaymentAuditEvent', schema);
