import mongoose from 'mongoose';

const aiServiceSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    version: {
      type: String,
      required: true,
      default: '1.0.0',
    },
    status: {
      type: String,
      enum: ['draft', 'sandbox', 'active', 'retired'],
      default: 'active',
      index: true,
    },
    mode: {
      type: String,
      enum: ['real', 'mock'],
      default: 'mock',
    },
    accepts: [
      {
        dataType: {
          type: String,
          enum: ['dicom', 'image', 'pdf', 'other'],
          required: true,
        },
        modality: [{ type: String }], // ['CR', 'DX', 'MR', 'CT']
        bodyPart: [{ type: String }], // ['CHEST', 'BRAIN', 'ABDOMEN']
        requiredSeries: [{ type: String }], // ['T2', 'FLAIR']
        maxFiles: { type: Number, default: 10 },
        maxSizeMB: { type: Number, default: 500 },
      },
    ],
    prepare: [
      {
        type: String,
        enum: ['deidentify', 'qc', 'select-series', 'strip-metadata'],
      },
    ],
    delivery: {
      mode: {
        type: String,
        enum: ['http-sync', 'http-async'],
        default: 'http-sync',
      },
      endpoint: {
        type: String,
        required: true,
      },
      dataAccess: {
        type: String,
        enum: ['orthanc-ref', 'signed-url', 'push-payload'],
        default: 'signed-url',
      },
    },
    reviewer: {
      type: String,
      default: 'radiologist',
    },
    slaMinutes: {
      type: Number,
      required: true,
      default: 720, // 12 hours
    },
    priceItem: {
      type: String,
      required: true, // e.g. 'SCAN_XRAY', 'SCAN_MRI'
    },
    consents: [
      {
        type: String,
        default: 'scan_review',
      },
    ],
    region: {
      type: String,
      default: 'IN',
    },
    owner: {
      type: String,
      default: 'Oeja AI Team',
    },
    health: {
      status: {
        type: String,
        enum: ['healthy', 'degraded', 'unreachable'],
        default: 'healthy',
      },
      lastCheckedAt: { type: Date, default: Date.now },
      error: { type: String, default: null },
      latencyMs: { type: Number, default: 0 },
    },
    lastTestedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

// Pre-save validation: BR-11 (Demo/mock services refuse to start/save with mock mode in production)
aiServiceSchema.pre('save', function (next) {
  if (process.env.APP_ENV === 'production' && this.mode === 'mock') {
    return next(new Error('BR-11 Violation: Mock AI services are strictly prohibited in production environment.'));
  }
  next();
});

const AiService = mongoose.model('AiService', aiServiceSchema);
export default AiService;
