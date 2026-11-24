import mongoose from 'mongoose';

const commissionSchema = new mongoose.Schema({
  basis: { type: String, enum: ['percentage_basis_points', 'fixed_paise'], required: true, immutable: true },
  value: { type: Number, min: 0, max: Number.MAX_SAFE_INTEGER, validate: Number.isSafeInteger, required: true, immutable: true },
}, { _id: false, strict: 'throw' });

const schema = new mongoose.Schema({
  version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
  pricesPaise: {
    REKHA_HALF: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
    REKHA_FULL: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
    REKHA_EXTRA_30: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
  },
  currency: { type: String, enum: ['INR'], required: true, default: 'INR', immutable: true },
  refundPolicy: {
    version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
    cancellationAtLeastSixHoursPercent: { type: Number, enum: [100], required: true, immutable: true },
    cancellationInsideSixHoursPercent: { type: Number, enum: [50], required: true, immutable: true },
    helperNoShowPercent: { type: Number, enum: [100], required: true, immutable: true },
    paidUnfulfilledPercent: { type: Number, enum: [100], required: true, immutable: true },
  },
  helperCommission: { type: commissionSchema, default: null, immutable: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, immutable: true },
  requestId: { type: String, required: true, maxlength: 128, immutable: true },
}, { timestamps: true, versionKey: false, strict: 'throw', autoIndex: false });

schema.path('helperCommission').validate({
  validator: (value) => !value || value.basis !== 'percentage_basis_points' || value.value <= 10000,
  message: 'Percentage commission must not exceed 10000 basis points.',
});

schema.index({ version: 1 }, { unique: true, name: 'uq_pricing_config_version' });
schema.pre('save', function insertOnly() { if (!this.isNew) throw new Error('Pricing configurations are immutable; publish a new version.'); });
for (const operation of ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace', 'deleteOne', 'deleteMany', 'findOneAndDelete']) {
  schema.pre(operation, function insertOnly() { throw new Error('Pricing configurations are immutable; publish a new version.'); });
}
schema.pre('bulkWrite', function insertOnly() { throw new Error('Pricing configurations are immutable; publish a new version.'); });

export default mongoose.models.PricingConfig || mongoose.model('PricingConfig', schema);
