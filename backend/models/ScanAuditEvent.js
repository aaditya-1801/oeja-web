import mongoose from 'mongoose';

/**
 * ScanAuditEvent
 * Append-only, tamper-evident audit log (Build Plan Ground Rule #5 & Step 11).
 * Mirrored to S3 Object Lock (WORM) / local WORM log; kept minimum 180 days in India (CERT-In).
 */
const scanAuditEventSchema = new mongoose.Schema(
  {
    eventId: {
      type: String,
      required: true,
      unique: true,
      immutable: true,
    },
    case: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ScanCase',
      index: true,
      immutable: true,
    },
    caseNo: {
      type: String,
      index: true,
      immutable: true,
    },
    action: {
      type: String,
      required: true,
      index: true,
      immutable: true,
    },
    actorUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      index: true,
      immutable: true,
    },
    actorRole: {
      type: String,
      required: true,
      immutable: true,
    },
    copyType: {
      type: String,
      enum: ['clinical', 'radiologist', 'research', 'identity_vault', 'system', 'none'],
      default: 'none',
      immutable: true,
    },
    reason: {
      type: String,
      default: '',
      immutable: true,
    },
    breakGlass: {
      type: Boolean,
      default: false,
      index: true,
      immutable: true,
    },
    ipAddress: {
      type: String,
      default: '',
      immutable: true,
    },
    device: {
      type: String,
      default: '',
      immutable: true,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
      immutable: true,
    },
    region: {
      type: String,
      default: 'ap-south-1',
      immutable: true,
    },
    wormStorageKey: {
      type: String,
      default: '',
      immutable: true,
    },
    eventHash: {
      type: String,
      required: true,
      immutable: true,
    },
    retainUntil: {
      type: Date,
      required: true,
      immutable: true,
    },
  },
  { timestamps: true, versionKey: false }
);

scanAuditEventSchema.index({ case: 1, createdAt: -1 });
scanAuditEventSchema.index({ action: 1, createdAt: -1 });

// Strictly enforce append-only immutability
scanAuditEventSchema.pre('save', function enforceAppendOnly(next) {
  if (!this.isNew) {
    return next(new Error('ScanAuditEvent records are strictly append-only and cannot be modified.'));
  }
  return next();
});

for (const op of [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'replaceOne',
  'findOneAndReplace',
  'deleteOne',
  'deleteMany',
  'findOneAndDelete',
]) {
  scanAuditEventSchema.pre(op, function blockMutation() {
    throw new Error('ScanAuditEvent records are strictly append-only and cannot be updated or deleted.');
  });
}

const ScanAuditEvent =
  mongoose.models.ScanAuditEvent || mongoose.model('ScanAuditEvent', scanAuditEventSchema);
export default ScanAuditEvent;
