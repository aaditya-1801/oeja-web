import mongoose from 'mongoose';

const { Schema } = mongoose;
const pharmacy = { type: Schema.Types.ObjectId, ref: 'Partner', required: true };

const stockSchema = new Schema({
  pharmacy,
  name: { type: String, required: true },
  nameKey: { type: String, required: true },
  quantity: { type: Number, required: true, min: 0 },
  reorderLevel: { type: Number, required: true, min: 0 },
}, { timestamps: true });

stockSchema.index({ pharmacy: 1, nameKey: 1 }, { unique: true });

const orderLine = new Schema({
  stockId: { type: Schema.Types.ObjectId, ref: 'PharmacyStock', required: true },
  name: { type: String, required: true },
  quantity: { type: Number, required: true, min: 1 },
}, { _id: false });

const orderSchema = new Schema({
  pharmacy,
  requestKey: { type: String, required: true },
  reference: { type: String, required: true },
  kind: { type: String, enum: ['prescription', 'otc'], required: true },
  fulfillment: { type: String, enum: ['pickup', 'delivery'], required: true },
  deliveryAddress: String,
  lines: { type: [orderLine], required: true },
  status: { type: String, enum: ['new', 'accepted', 'progress', 'done', 'declined'], default: 'new' },
}, { timestamps: true });

orderSchema.index({ pharmacy: 1, requestKey: 1 }, { unique: true });
orderSchema.index({ pharmacy: 1, status: 1, createdAt: -1 });

export const PharmacyStock = mongoose.model('PharmacyStock', stockSchema);
export const PharmacyOrder = mongoose.model('PharmacyOrder', orderSchema);
