import mongoose from 'mongoose';

const scanItemSchema = new mongoose.Schema(
  {
    case: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ScanCase',
      required: true,
      index: true,
    },
    fileKey: {
      type: String,
      required: true,
    },
    bucket: {
      type: String,
      default: 'oeja-uploads',
    },
    originalFilename: {
      type: String,
      required: true,
    },
    mimeType: {
      type: String,
    },
    sha256: {
      type: String,
      index: true,
    },
    sizeBytes: {
      type: Number,
      required: true,
    },
    detectedType: {
      type: String,
      enum: ['dicom', 'image', 'pdf', 'other'],
      default: 'other',
      index: true,
    },
    facts: {
      modality: { type: String }, // e.g. 'CR', 'DX', 'MR', 'CT'
      bodyPart: { type: String }, // e.g. 'CHEST', 'BRAIN', 'ABDOMEN'
      series: [
        {
          seriesInstanceUid: String,
          seriesDescription: String,
          numberOfInstances: Number,
          modality: String,
        },
      ],
      tagsSummary: {
        type: mongoose.Schema.Types.Mixed,
        default: {},
      },
      fileCount: { type: Number, default: 1 },
      ageBand: { type: String }, // e.g. '40-49'
      sex: { type: String }, // 'M', 'F', 'O'
    },
    scanResult: {
      type: mongoose.Schema.Types.Mixed,
    },
    qc: {
      passed: { type: Boolean, default: true },
      score: { type: Number, default: 1.0 },
      issues: [String],
      checkedAt: Date,
    },
    deidentified: {
      isDeidentified: { type: Boolean, default: false },
      deidentifiedFileKey: String,
      orthancId: String,
      processedAt: Date,
    },
  },
  { timestamps: true }
);

const ScanItem = mongoose.model('ScanItem', scanItemSchema);
export default ScanItem;
