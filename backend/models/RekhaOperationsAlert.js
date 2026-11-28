import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  booking: { type: mongoose.Schema.Types.ObjectId, ref: 'RekhaBooking', required: true, immutable: true },
  type: { type: String, enum: ['ASSIGNMENT_OFFERS_EXHAUSTED'], required: true, immutable: true },
  requestId: { type: String, required: true, maxlength: 128, immutable: true },
  offerCount: { type: Number, required: true, min: 3, max: 3, immutable: true },
  occurredAt: { type: Date, required: true, immutable: true },
}, { timestamps: false, versionKey: false, strict: 'throw', autoIndex: false });

schema.index({ booking: 1, type: 1 }, { unique: true, name: 'uq_rekha_ops_alert_booking_type' });
schema.index({ occurredAt: -1 }, { name: 'ix_rekha_ops_alert_time' });
schema.pre('save', function appendOnly() { if (!this.isNew) throw new Error('Rekha operations alerts are append-only.'); });
for (const operation of ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace', 'deleteOne', 'deleteMany', 'findOneAndDelete', 'bulkWrite']) {
  schema.pre(operation, function appendOnly() { throw new Error('Rekha operations alerts are append-only.'); });
}

export default mongoose.models.RekhaOperationsAlert || mongoose.model('RekhaOperationsAlert', schema);
