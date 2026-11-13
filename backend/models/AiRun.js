import mongoose from 'mongoose';

const aiRunSchema = new mongoose.Schema(
  {
    case: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ScanCase',
      required: true,
      index: true,
    },
    serviceCode: {
      type: String,
      required: true,
    },
    serviceVersion: {
      type: String,
    },
    requestId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['pending', 'dispatched', 'completed', 'failed'],
      default: 'pending',
      index: true,
    },
    startedAt: {
      type: Date,
      default: Date.now,
    },
    finishedAt: {
      type: Date,
    },
    inputHashes: [
      {
        type: String,
      },
    ],
    error: {
      code: String,
      message: String,
      details: mongoose.Schema.Types.Mixed,
    },
    latencyMs: {
      type: Number,
    },
    serviceToken: {
      type: String,
    },
  },
  { timestamps: true }
);

const AiRun = mongoose.model('AiRun', aiRunSchema);
export default AiRun;
