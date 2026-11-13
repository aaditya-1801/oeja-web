import mongoose from 'mongoose';

const priceItemSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    }, // e.g. 'SCAN_XRAY', 'SCAN_CT', 'SCAN_MRI'
    title: {
      type: String,
      required: true,
      trim: true,
    },
    amount: {
      type: Number,
      required: true, // in INR
    },
    currency: {
      type: String,
      default: 'INR',
    },
    modality: {
      type: String, // 'CR/DX', 'CT', 'MR', etc.
    },
    description: {
      type: String,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

const PriceItem = mongoose.model('PriceItem', priceItemSchema);
export default PriceItem;
