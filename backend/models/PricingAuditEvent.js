import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  _id: { type: mongoose.Schema.Types.ObjectId, required: true, default: () => new mongoose.Types.ObjectId(), immutable: true },
  actorType: { type: String, enum: ['ADMIN', 'SYSTEM'], required: true, immutable: true },
  adminActorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, immutable: true },
  action: { type: String, enum: ['PRICING_INITIALIZED', 'PRICING_PUBLISHED'], required: true, immutable: true },
  pricingConfigVersion: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
  requestId: { type: String, required: true, maxlength: 128, immutable: true },
  changedComponents: [{ type: String, enum: ['REKHA_HALF', 'REKHA_FULL', 'REKHA_EXTRA_30', 'HELPER_COMMISSION'], immutable: true }],
  occurredAt: { type: Date, required: true, default: Date.now, immutable: true },
}, { timestamps: false, versionKey: false, strict: 'throw', autoIndex: false });

schema.index({ pricingConfigVersion: 1 }, { unique: true, name: 'uq_pricing_audit_version' });
schema.index({ occurredAt: -1 }, { name: 'ix_pricing_audit_time' });
schema.pre('validate', function requireAdminActor(next) {
  if (this.action === 'PRICING_PUBLISHED' && (!this.adminActorId || this.actorType !== 'ADMIN')) return next(new Error('Pricing publication audit events require an Admin actor.'));
  next();
});
schema.pre('save', function appendOnly() { if (!this.isNew) throw new Error('Pricing audit events are append-only.'); });
for (const operation of ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace', 'deleteOne', 'deleteMany', 'findOneAndDelete']) {
  schema.pre(operation, function appendOnly() { throw new Error('Pricing audit events are append-only.'); });
}
schema.pre('bulkWrite', function appendOnly() { throw new Error('Pricing audit events are append-only.'); });

export default mongoose.models.PricingAuditEvent || mongoose.model('PricingAuditEvent', schema);
