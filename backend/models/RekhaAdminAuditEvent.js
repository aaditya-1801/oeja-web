import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  _id: { type: mongoose.Schema.Types.ObjectId, required: true, default: () => new mongoose.Types.ObjectId(), immutable: true },
  adminActorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  hospitalId: { type: mongoose.Schema.Types.ObjectId, ref: 'Hospital', required: true, immutable: true },
  action: { type: String, enum: ['HOSPITAL_CREATED', 'HOSPITAL_UPDATED', 'REKHA_ENABLED', 'REKHA_DISABLED'], required: true, immutable: true },
  requestId: { type: String, required: true, maxlength: 128, immutable: true },
  changedFields: [{ type: String, enum: ['name', 'address', 'location', 'timeZone', 'departments', 'opdHours', 'gates', 'rekhaEnabled', 'hfrId', 'partner', 'bookingConfig'], immutable: true }],
  occurredAt: { type: Date, required: true, default: Date.now, immutable: true },
}, { timestamps: false, versionKey: false, strict: 'throw' });

schema.index({ hospitalId: 1, occurredAt: -1 });
schema.pre('save', function appendOnly() { if (!this.isNew) throw new Error('Rekha admin audit events are append-only.'); });
for (const operation of ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace', 'deleteOne', 'deleteMany', 'findOneAndDelete']) {
  schema.pre(operation, function appendOnly() { throw new Error('Rekha admin audit events are append-only.'); });
}
schema.pre('bulkWrite', function appendOnly() { throw new Error('Rekha admin audit events are append-only.'); });

export default mongoose.models.RekhaAdminAuditEvent || mongoose.model('RekhaAdminAuditEvent', schema);
