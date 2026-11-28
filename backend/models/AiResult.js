import mongoose from 'mongoose';

const aiResultSchema = new mongoose.Schema(
  {
    run: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AiRun',
      required: true,
      index: true,
    },
    case: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ScanCase',
      required: true,
      index: true,
    },
    findings: [
      {
        label: { type: String, required: true },
        score: { type: Number, required: true },
        region: { type: String },
        description: { type: String },
        confidence: { type: String }, // 'High', 'Medium', 'Low'
      },
    ],
    artifactKeys: [
      {
        type: { type: String, default: 'heatmap' }, // 'heatmap', 'segmentation', 'overlay'
        key: { type: String },
        url: { type: String },
      },
    ],
    lowConfidence: {
      type: Boolean,
      default: false,
    },
    modelName: {
      type: String,
      required: true,
    },
    modelVersion: {
      type: String,
      required: true,
    },
    summary: {
      type: String,
    },
    isDraft: {
      type: Boolean,
      default: true, // BR-03: Strictly draft; never directly shown to patient without radiologist sign-off
    },
  },
  { timestamps: true }
);

const AiResult = mongoose.model('AiResult', aiResultSchema);
export default AiResult;
