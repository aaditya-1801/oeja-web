import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  refundOperation: { type: mongoose.Schema.Types.ObjectId, ref: 'RefundOperation', required: true, immutable: true },
  payment: { type: mongoose.Schema.Types.ObjectId, ref: 'RekhaPayment', required: true, immutable: true },
  booking: { type: mongoose.Schema.Types.ObjectId, ref: 'RekhaBooking', required: true, immutable: true },
  eventKey: { type: String, required: true, maxlength: 180, immutable: true },
  action: { type: String, enum: ['CLAIMED', 'RECONCILIATION_CLAIMED', 'PROVIDER_ACCEPTED', 'RETRY_SCHEDULED', 'COMPLETED', 'FAILED', 'STATUS_RECONCILED'], required: true, immutable: true },
  actorType: { type: String, enum: ['SYSTEM'], required: true, default: 'SYSTEM', immutable: true },
  attempt: { type: Number, min: 0, validate: Number.isSafeInteger, required: true, immutable: true },
  requestId: { type: String, required: true, maxlength: 128, immutable: true },
  amountPaise: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
  providerRefundId: { type: String, default: null, maxlength: 128, immutable: true },
  outcomeCode: { type: String, default: null, maxlength: 80, immutable: true },
  occurredAt: { type: Date, required: true, immutable: true, default: Date.now },
}, { timestamps: false, versionKey: false, strict: 'throw', autoIndex: false });

schema.index({ eventKey: 1 }, { unique: true, name: 'uq_refund_audit_event_key' });
schema.index({ refundOperation: 1, occurredAt: 1 }, { name: 'ix_refund_audit_operation_time' });
schema.pre('save', function appendOnly() { if (!this.isNew) throw new Error('Refund audit events are append-only.'); });
for (const operation of ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace', 'deleteOne', 'deleteMany', 'findOneAndDelete']) {
  schema.pre(operation, function appendOnly() { throw new Error('Refund audit events are append-only.'); });
}
schema.pre('bulkWrite', function appendOnly() { throw new Error('Refund audit events are append-only.'); });

export default mongoose.models.RefundAuditEvent || mongoose.model('RefundAuditEvent', schema);
