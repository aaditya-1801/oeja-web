import mongoose from 'mongoose';

const rejectBlankRefundReferenceUpdate = function rejectBlankRefundReferenceUpdate(next) {
  const update = this.getUpdate();
  if (Array.isArray(update)) return next(new Error('Pipeline updates are not supported for refund records.'));
  const values = { ...(update || {}), ...(update?.$set || {}), ...(update?.$setOnInsert || {}) };
  if (Object.hasOwn(values, 'providerRefundId') && typeof values.providerRefundId === 'string' && !values.providerRefundId.trim()) {
    return next(new Error('providerRefundId must not be blank.'));
  }
  next();
};

const schema = new mongoose.Schema({
  payment: { type: mongoose.Schema.Types.ObjectId, ref: 'RekhaPayment', required: true, immutable: true },
  booking: { type: mongoose.Schema.Types.ObjectId, ref: 'RekhaBooking', required: true, immutable: true },
  idempotencyKey: { type: String, required: true, maxlength: 128, immutable: true },
  amountPaise: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
  currency: { type: String, enum: ['INR'], required: true, default: 'INR', immutable: true },
  policyVersion: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
  reason: {
    type: String,
    enum: [
      'cancellation_early',
      'cancellation_late',
      'cancellation_before_lock',
      'cancellation_after_lock',
      'ops_emergency_waiver',
      'fake_qr_refund_first',
      'helper_no_show',
      'paid_unfulfilled',
    ],
    required: true,
    immutable: true,
  },
  determinationAuditEventId: { type: mongoose.Schema.Types.ObjectId, default: null, immutable: true },
  state: { type: String, enum: ['queued', 'submitting', 'provider_pending', 'unknown_reconcile', 'succeeded', 'failed'], required: true, default: 'queued' },
  attempts: { type: Number, min: 0, validate: Number.isSafeInteger, default: 0 },
  nextAttemptAt: { type: Date, default: null },
  leaseToken: { type: String, default: null, select: false },
  leaseUntil: { type: Date, default: null },
  lastFailureCode: { type: String, default: null, maxlength: 80 },
  providerRefundId: {
    type: String, default: null, trim: true, minlength: 1, maxlength: 128,
    validate: { validator: (value) => value == null || (typeof value === 'string' && value.trim().length > 0), message: 'Provider refund references must not be blank.' },
  },
  providerRefundStatus: { type: String, enum: ['pending', 'processed', 'failed'], default: null },
  providerRefundCreatedAt: { type: Date, default: null },
  completedAt: { type: Date, default: null },
}, { timestamps: true, versionKey: false, strict: 'throw', autoIndex: false });

schema.pre('validate', function requireDeterminationAudit(next) {
  if (['helper_no_show', 'paid_unfulfilled', 'ops_emergency_waiver', 'fake_qr_refund_first'].includes(this.reason) && !this.determinationAuditEventId) {
    return next(new Error('No-show, unfulfilled, waiver, and Fake QR refunds require an audited operational determination.'));
  }
  next();
});

schema.index({ payment: 1, idempotencyKey: 1 }, { unique: true, name: 'uq_refund_payment_idempotency' });
schema.index({ payment: 1, reason: 1 }, { unique: true, name: 'uq_refund_payment_reason' });
schema.index({ determinationAuditEventId: 1 }, { unique: true, partialFilterExpression: { determinationAuditEventId: { $type: 'objectId' } }, name: 'uq_refund_determination_event' });
schema.index({ providerRefundId: 1 }, { unique: true, partialFilterExpression: { providerRefundId: { $type: 'string' } }, name: 'uq_refund_provider_reference' });
schema.index({ state: 1, updatedAt: 1 }, { name: 'ix_refund_reconciliation_queue' });
schema.index({ state: 1, nextAttemptAt: 1, leaseUntil: 1, createdAt: 1 }, { name: 'ix_refund_worker_claim' });
for (const operation of ['deleteOne', 'deleteMany', 'findOneAndDelete', 'replaceOne', 'findOneAndReplace']) {
  schema.pre(operation, function preserveRefundHistory() { throw new Error('Refund operations cannot be deleted or replaced.'); });
}
for (const operation of ['updateOne', 'updateMany', 'findOneAndUpdate']) schema.pre(operation, rejectBlankRefundReferenceUpdate);

export default mongoose.models.RefundOperation || mongoose.model('RefundOperation', schema);
