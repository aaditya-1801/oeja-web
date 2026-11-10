import mongoose from 'mongoose';

const routingRuleSchema = new mongoose.Schema(
  {
    priority: {
      type: Number,
      required: true,
      default: 100, // Lower value = higher priority
      index: true,
    },
    serviceCode: {
      type: String,
      required: true,
      index: true,
    },
    conditions: {
      dataType: { type: String }, // 'dicom', 'image', 'pdf', 'other'
      modality: [{ type: String }], // ['CR', 'DX']
      bodyPart: [{ type: String }], // ['CHEST']
      requiredSeries: [{ type: String }],
      customMatch: { type: mongoose.Schema.Types.Mixed },
    },
    active: {
      type: Boolean,
      default: true,
      index: true,
    },
    description: {
      type: String,
      trim: true,
    },
  },
  { timestamps: true }
);

const RoutingRule = mongoose.model('RoutingRule', routingRuleSchema);
export default RoutingRule;
