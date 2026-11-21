import mongoose from 'mongoose';

const visitStepSchema = new mongoose.Schema({
  eventId: { type: String, required: true, unique: true, immutable: true },
  booking: { type: mongoose.Schema.Types.ObjectId, ref: 'RekhaBooking', required: true, immutable: true },
  step: { type: String, enum: ['assigned', 'meeting_code_failed', 'checked_in', 'in_progress', 'completed'], required: true, immutable: true },
  actorUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  actorRole: { type: String, enum: ['Helper'], required: true, immutable: true },
  requestId: { type: String, required: true, maxlength: 128, immutable: true },
  occurredAt: { type: Date, required: true, immutable: true },
  attemptsRemaining: { type: Number, min: 0, max: 5, default: null, immutable: true },
}, { timestamps: false, strict: 'throw', autoIndex: false });

visitStepSchema.index({ booking: 1, occurredAt: 1 });
for (const operation of ['updateOne', 'updateMany', 'replaceOne', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'findOneAndDelete', 'findOneAndReplace']) {
  visitStepSchema.pre(operation, function rejectMutation() { throw new Error('VisitStep events are append-only.'); });
}
visitStepSchema.pre('save', function rejectExistingDocumentMutation() {
  if (!this.isNew) throw new Error('VisitStep events are append-only.');
});

export default mongoose.models.VisitStep || mongoose.model('VisitStep', visitStepSchema);
