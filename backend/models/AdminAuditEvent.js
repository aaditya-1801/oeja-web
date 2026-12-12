import mongoose from 'mongoose';

const immutableAuditEventSchema = new mongoose.Schema({
  adminActorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    immutable: true,
  },
  helperId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Helper',
    required() { return this.action?.startsWith('HELPER_'); },
    immutable: true,
  },
  targetUserId: {
    type: mongoose.Schema.Types.ObjectId, ref: 'User', immutable: true,
    required() { return this.action === 'PARTNER_PROFILE_UPDATED' || this.action?.startsWith('USER_ACCESS_'); },
  },
  action: {
    type: String,
    enum: ['HELPER_APPROVED', 'HELPER_REJECTED', 'HELPER_KYC_SIGNED_URL_ISSUED',
      'HELPER_SERVICES_UPDATED', 'USER_ACCESS_SUSPENDED', 'USER_ACCESS_RESTORED', 'PARTNER_PROFILE_UPDATED'],
    required: true,
    immutable: true,
  },
  requestId: { type: String, required: true, maxlength: 128, immutable: true },
  occurredAt: { type: Date, required: true, default: Date.now, immutable: true },
}, { timestamps: false, versionKey: false, strict: 'throw' });

immutableAuditEventSchema.index({ adminActorId: 1, occurredAt: -1 });
immutableAuditEventSchema.index({ helperId: 1, occurredAt: -1 });
immutableAuditEventSchema.index({ targetUserId: 1, occurredAt: -1 });

immutableAuditEventSchema.pre('save', function preventAuditEventEdits() {
  if (!this.isNew) throw new Error('Admin audit events are append-only.');
});

for (const operation of [
  'updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace',
  'deleteOne', 'deleteMany', 'findOneAndDelete',
]) {
  immutableAuditEventSchema.pre(operation, function preventAuditEventMutation() {
    throw new Error('Admin audit events are append-only.');
  });
}

immutableAuditEventSchema.pre('bulkWrite', function preventAuditBulkMutation() {
  throw new Error('Admin audit events are append-only.');
});

const AdminAuditEvent = mongoose.models.AdminAuditEvent
  || mongoose.model('AdminAuditEvent', immutableAuditEventSchema);

export default AdminAuditEvent;
