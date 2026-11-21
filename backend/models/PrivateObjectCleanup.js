import mongoose from 'mongoose';

const privateObjectCleanupSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  helper: { type: mongoose.Schema.Types.ObjectId, ref: 'Helper', required: true },
  objectKeys: { type: [String], required: true, select: false },
  state: { type: String, enum: ['Uploading', 'Pending', 'Complete'], default: 'Uploading', index: true },
  attempts: { type: Number, default: 0 },
  nextAttemptAt: { type: Date, default: Date.now, index: true },
  lastError: { type: String, default: '' },
}, { timestamps: true });

const PrivateObjectCleanup = mongoose.models.PrivateObjectCleanup
  || mongoose.model('PrivateObjectCleanup', privateObjectCleanupSchema);

export default PrivateObjectCleanup;
