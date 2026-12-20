import mongoose from 'mongoose';

const componentSchema = new mongoose.Schema({
  code: {
    type: String,
    enum: [
      'REKHA_HALF',
      'REKHA_FULL',
      'REKHA_HOURLY_UPFRONT',
      'REKHA_HOURLY_BALANCE',
      'REKHA_ADDON',
      'REKHA_TRIP_PROTECTION',
    ],
    required: true,
    immutable: true,
  },
  amountPaise: { type: Number, required: true, min: 0, validate: Number.isSafeInteger, immutable: true },
}, { _id: false, strict: 'throw' });

const providerReference = (maxLength) => ({
  type: String, default: null, trim: true, minlength: 1, maxlength: maxLength,
  validate: { validator: (value) => value == null || (typeof value === 'string' && value.trim().length > 0), message: 'Provider references must not be blank.' },
});

const rejectBlankProviderReferences = function rejectBlankProviderReferences(next) {
  const update = this.getUpdate();
  if (Array.isArray(update)) return next(new Error('Pipeline updates are not supported for payment records.'));
  const values = { ...(update || {}), ...(update?.$set || {}), ...(update?.$setOnInsert || {}) };
  for (const field of ['providerOrderId', 'providerPaymentId']) {
    if (Object.hasOwn(values, field) && typeof values[field] === 'string' && !values[field].trim()) {
      return next(new Error(`${field} must not be blank.`));
    }
  }
  next();
};

const schema = new mongoose.Schema({
  booking: { type: mongoose.Schema.Types.ObjectId, ref: 'RekhaBooking', required: true, immutable: true },
  bookedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  paymentStage: { type: String, enum: ['upfront', 'balance'], default: 'upfront', immutable: true },
  attempt: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
  idempotencyKey: { type: String, required: true, maxlength: 128, immutable: true },
  amountPaise: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
  currency: { type: String, enum: ['INR'], required: true, default: 'INR', immutable: true },
  pricingConfigVersion: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
  priceComponents: { type: [componentSchema], required: true, immutable: true },
  provider: { type: String, enum: ['razorpay'], required: true, default: 'razorpay', immutable: true },
  demoMethod: { type: String, enum: ['upi', 'card', 'netbanking'], immutable: true },
  providerEnvironment: { type: String, enum: ['test', 'live', 'demo'], required: true, immutable: true },
  providerOrderId: providerReference(128),
  providerPaymentId: providerReference(128),
  providerReceipt: providerReference(40),
  orderCreationLeaseUntil: { type: Date, default: null },
  captureState: { type: String, enum: ['pending', 'authorized', 'captured', 'failed'], default: 'pending' },
  state: { type: String, enum: ['order_pending', 'order_created', 'authorized', 'captured', 'failed', 'refund_pending', 'partially_refunded', 'refunded', 'reconciliation_required'], required: true, default: 'order_pending' },
  capturedAmountPaise: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
  refundedAmountPaise: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
  refundReservedAmountPaise: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
  capturedAt: { type: Date, default: null },
}, { timestamps: true, versionKey: false, strict: 'throw', autoIndex: false });

schema.index({ provider: 1, providerOrderId: 1 }, { unique: true, partialFilterExpression: { providerOrderId: { $type: 'string' } }, name: 'uq_rekha_payment_provider_order' });
schema.index({ provider: 1, providerPaymentId: 1 }, { unique: true, partialFilterExpression: { providerPaymentId: { $type: 'string' } }, name: 'uq_rekha_payment_provider_payment' });
schema.index({ provider: 1, providerReceipt: 1 }, { unique: true, partialFilterExpression: { providerReceipt: { $type: 'string' } }, name: 'uq_rekha_payment_provider_receipt' });
schema.index({ booking: 1, attempt: 1 }, { unique: true, name: 'uq_rekha_payment_booking_attempt' });
schema.index({ bookedBy: 1, idempotencyKey: 1 }, { unique: true, name: 'uq_rekha_payment_idempotency' });
schema.index({ booking: 1, state: 1 }, { name: 'ix_rekha_payment_booking_state' });
for (const operation of ['deleteOne', 'deleteMany', 'findOneAndDelete', 'replaceOne', 'findOneAndReplace']) {
  schema.pre(operation, function preservePaymentHistory() { throw new Error('Rekha payment records cannot be deleted or replaced.'); });
}
for (const operation of ['updateOne', 'updateMany', 'findOneAndUpdate']) schema.pre(operation, rejectBlankProviderReferences);

export default mongoose.models.RekhaPayment || mongoose.model('RekhaPayment', schema);
