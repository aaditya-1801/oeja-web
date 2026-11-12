import mongoose from 'mongoose';

const helperDocumentSchema = new mongoose.Schema({
  documentType: {
    type: String,
    enum: ['Kyc', 'PoliceVerification'],
    required: true,
  },
  objectKey: { type: String, required: true, select: false },
  originalName: { type: String, required: true },
  contentType: { type: String, enum: ['application/pdf', 'image/jpeg', 'image/png'], required: true },
  size: { type: Number, required: true, min: 1 },
  submittedAt: { type: Date, default: Date.now },
}, { _id: false });

const helperSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    unique: true,
    index: true,
  },
  verificationStatus: {
    type: String,
    enum: ['Pending', 'Approved', 'Rejected'],
    default: 'Pending',
    index: true,
  },
  documents: {
    type: [helperDocumentSchema],
    default: [],
    validate: {
      validator(documents) {
        const types = documents.map((document) => document.documentType);
        return new Set(types).size === types.length;
      },
      message: 'Each Helper verification document type may only be submitted once.',
    },
  },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  reviewedAt: { type: Date, default: null },
  rejectionReason: { type: String, trim: true, maxlength: 500, default: '' },
}, { timestamps: true });

const Helper = mongoose.models.Helper || mongoose.model('Helper', helperSchema);

export default Helper;
