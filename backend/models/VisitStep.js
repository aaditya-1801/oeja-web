import mongoose from 'mongoose';

const gpsSchema = new mongoose.Schema({
  lat: { type: Number, min: -90, max: 90, default: null, immutable: true },
  lng: { type: Number, min: -180, max: 180, default: null, immutable: true },
}, { _id: false });

const visitStepSchema = new mongoose.Schema({
  eventId: { type: String, required: true, unique: true, immutable: true },
  booking: { type: mongoose.Schema.Types.ObjectId, ref: 'RekhaBooking', required: true, immutable: true },
  step: {
    type: String,
    enum: [
      'assigned',
      'meeting_code_failed',
      'on_the_way',
      'met_patient',
      'checked_in',
      'at_hospital',
      'in_queue',
      'in_progress',
      'test_done',
      'leaving',
      'pending_closure_confirmation',
      'closure_confirmed',
      'closure_auto_confirmed',
      'closure_disputed',
      'service_ended',
      'completed',
      'closed',
      'shift_handover_started',
      'shift_handed_over',
      'emergency_triggered',
      'worker_cancelled_accepted',
    ],
    required: true,
    immutable: true,
  },
  actorUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  actorRole: { type: String, enum: ['Helper', 'Patient', 'Admin', 'System'], required: true, default: 'Helper', immutable: true },
  requestId: { type: String, required: true, maxlength: 128, immutable: true },
  occurredAt: { type: Date, required: true, immutable: true },
  attemptsRemaining: { type: Number, min: 0, max: 5, default: null, immutable: true },
  gps: { type: gpsSchema, default: undefined, immutable: true },
  note: { type: String, maxlength: 400, default: '', immutable: true },
}, { timestamps: false, strict: 'throw', autoIndex: false });

visitStepSchema.index({ booking: 1, occurredAt: 1 });
for (const operation of ['updateOne', 'updateMany', 'replaceOne', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'findOneAndDelete', 'findOneAndReplace']) {
  visitStepSchema.pre(operation, function rejectMutation() { throw new Error('VisitStep events are append-only.'); });
}
visitStepSchema.pre('save', function rejectExistingDocumentMutation() {
  if (!this.isNew) throw new Error('VisitStep events are append-only.');
});

export default mongoose.models.VisitStep || mongoose.model('VisitStep', visitStepSchema);
