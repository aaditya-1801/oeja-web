import mongoose from 'mongoose';

const rekhaShiftSchema = new mongoose.Schema({
  booking: { type: mongoose.Schema.Types.ObjectId, ref: 'RekhaBooking', required: true, index: true },
  shiftNumber: { type: Number, required: true, min: 1 },
  helper: { type: mongoose.Schema.Types.ObjectId, ref: 'Helper', required: true },
  plannedHours: { type: Number, required: true, min: 1, max: 8, default: 8 },
  startedAt: { type: Date, default: null },
  maxEndAt: { type: Date, default: null }, // Hard 8-hour cap
  endedAt: { type: Date, default: null },
  status: {
    type: String,
    enum: ['scheduled', 'active', 'handover_pending', 'overlap_in_progress', 'handed_over', 'completed'],
    default: 'scheduled',
  },
  replacementHelper: { type: mongoose.Schema.Types.ObjectId, ref: 'Helper', default: null },
  replacementChosenBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  handover: {
    alertSentAt: { type: Date, default: null },
    overlapStartedAt: { type: Date, default: null },
    minOverlapEndsAt: { type: Date, default: null }, // Enforces 5-min bedside overlap
    replacementArrivedAt: { type: Date, default: null },
    familyArrivalConfirmedAt: { type: Date, default: null },
    familyConfirmedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    handoverCompletedAt: { type: Date, default: null },
    handoverNotes: { type: String, trim: true, maxlength: 1000, default: '' },
  },
}, { timestamps: true });

rekhaShiftSchema.index({ booking: 1, shiftNumber: 1 }, { unique: true });

export default mongoose.models.RekhaShift || mongoose.model('RekhaShift', rekhaShiftSchema);
