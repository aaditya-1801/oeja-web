import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  _id: { type: String, enum: ['rekha-pricing'], required: true },
  currentVersion: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
}, { versionKey: false, strict: 'throw', autoIndex: false });

export default mongoose.models.PricingConfigState || mongoose.model('PricingConfigState', schema);
