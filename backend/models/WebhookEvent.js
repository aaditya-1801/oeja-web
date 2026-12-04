import mongoose from 'mongoose';

const paymentDataSchema = new mongoose.Schema({
  paymentId: { type: String, maxlength: 128 }, orderId: { type: String, maxlength: 128 },
  amountPaise: { type: Number, min: 1, validate: Number.isSafeInteger }, currency: { type: String, maxlength: 8 },
  providerStatus: { type: String, maxlength: 32 },
}, { _id: false, strict: 'throw' });

const schema = new mongoose.Schema({
  provider: { type: String, enum: ['razorpay'], required: true, immutable: true },
  providerEnvironment: { type: String, enum: ['test', 'live'], required: true, immutable: true },
  eventId: { type: String, required: true, maxlength: 200, immutable: true },
  eventType: { type: String, required: true, maxlength: 120, immutable: true },
  payloadHash: { type: String, required: true, match: /^[a-f0-9]{64}$/, immutable: true },
  // Minimal normalized event data only. Raw body, signatures and card/customer data are never persisted.
  paymentData: { type: paymentDataSchema, default: undefined, immutable: true },
  receivedAt: { type: Date, required: true, default: Date.now, immutable: true },
  processingState: { type: String, enum: ['received', 'processing', 'processed', 'retry', 'dead_letter'], required: true, default: 'received' },
  attempts: { type: Number, min: 0, validate: Number.isSafeInteger, default: 0 },
  nextAttemptAt: { type: Date, default: null },
  processedAt: { type: Date, default: null },
}, { timestamps: true, versionKey: false, strict: 'throw', autoIndex: false });

schema.index({ provider: 1, providerEnvironment: 1, eventId: 1 }, { unique: true, name: 'uq_webhook_provider_environment_event' });
schema.index({ processingState: 1, nextAttemptAt: 1, receivedAt: 1 }, { name: 'ix_webhook_delivery_queue' });
schema.index({ processingState: 1, nextAttemptAt: 1, receivedAt: 1, _id: 1 }, { name: 'ix_webhook_worker_claim' });
for (const operation of ['deleteOne', 'deleteMany', 'findOneAndDelete', 'replaceOne', 'findOneAndReplace']) {
  schema.pre(operation, function preserveWebhookHistory() { throw new Error('Webhook inbox events cannot be deleted or replaced.'); });
}
schema.pre('bulkWrite', function preserveWebhookHistory() { throw new Error('Webhook inbox events cannot be bulk replaced or deleted.'); });

export default mongoose.models.WebhookEvent || mongoose.model('WebhookEvent', schema);
