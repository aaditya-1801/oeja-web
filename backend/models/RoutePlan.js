import mongoose from 'mongoose';

const routePlanSchema = new mongoose.Schema(
  {
    case: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ScanCase',
      required: true,
      index: true,
    },
    items: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'ScanItem',
      },
    ],
    serviceCode: {
      type: String,
      required: true,
    },
    serviceName: {
      type: String,
    },
    serviceVersion: {
      type: String,
    },
    steps: [
      {
        type: String, // e.g. 'deidentify', 'qc', 'select-series'
      },
    ],
    ruleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RoutingRule',
    },
    reason: {
      type: String,
      required: true, // Explainable routing description
    },
    decidedBy: {
      type: String,
      enum: ['auto', 'admin'],
      default: 'auto',
    },
    overrideReason: {
      type: String,
    },
    overriddenBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    at: {
      type: Date,
      default: Date.now,
    },
    priceItemCode: {
      type: String,
    },
    calculatedPrice: {
      type: Number,
    },
    currency: {
      type: String,
      default: 'INR',
    },
    slaMinutes: {
      type: Number,
    },
  },
  { timestamps: true }
);

const RoutePlan = mongoose.model('RoutePlan', routePlanSchema);
export default RoutePlan;
