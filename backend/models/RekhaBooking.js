import mongoose from 'mongoose';

const priceComponentSchema = new mongoose.Schema({
  code: { type: String, enum: ['REKHA_HALF', 'REKHA_FULL'], required: true, immutable: true },
  amountPaise: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
}, { _id: false });

const priceSnapshotSchema = new mongoose.Schema({
  pricingConfigVersion: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
  components: { type: [priceComponentSchema], required: true, immutable: true },
  totalAmountPaise: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
  currency: { type: String, enum: ['INR'], required: true, default: 'INR', immutable: true },
  refundPolicyVersion: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
}, { _id: false, strict: 'throw' });

const rekhaBookingSchema = new mongoose.Schema({
  patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, immutable: true },
  bookedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  hospital: { type: mongoose.Schema.Types.ObjectId, ref: 'Hospital', required: true, immutable: true },
  department: { type: String, required: true, trim: true, maxlength: 100, immutable: true },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/, immutable: true },
  slotStart: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/, immutable: true },
  slotOffsetMinutes: { type: Number, min: -840, max: 840, immutable: true },
  durationCode: { type: String, enum: ['half_day', 'full_day'], required: true, immutable: true },
  durationMinutes: { type: Number, min: 1, required: true, immutable: true },
  notes: { type: String, trim: true, maxlength: 1000, default: '', immutable: true },
  status: { type: String, enum: ['pending_payment', 'confirmed', 'cancelled', 'expired', 'unfulfilled'], default: 'pending_payment' },
  expiresAt: { type: Date, default: null },
  idempotencyKey: { type: String, select: false, immutable: true },
  requestFingerprint: { type: String, select: false, immutable: true },
  reservationLeaseUntil: { type: Date, default: null },
  reservedSlotKeys: [{ slotStart: { type: String, required: true }, offsetMinutes: { type: Number }, departmentKey: { type: String, required: true } }],
  capacityReservationState: { type: String, enum: ['reserving', 'held', 'compensating', 'releasing', 'released'], default: 'reserving' },
  reservationFailureCode: { type: String, default: '' },
  helper: { type: mongoose.Schema.Types.ObjectId, ref: 'Helper', default: null },
  assignmentState: { type: String, enum: ['not_started', 'pending', 'offered', 'assigned', 'unfulfilled'], default: 'not_started' },
  assignmentOfferCount: { type: Number, min: 0, max: 3, default: 0 },
  activeAssignmentOffer: { type: mongoose.Schema.Types.ObjectId, ref: 'RekhaAssignmentOffer', default: null },
  assignmentNextActionAt: { type: Date, default: null },
  assignmentRequestId: { type: String, maxlength: 128, default: '' },
  visitStatus: { type: String, enum: ['unassigned', 'assigned', 'checked_in', 'in_progress', 'completed'], default: 'unassigned' },
  assignedAt: { type: Date, default: null },
  meetingCodeHash: { type: String, select: false, default: null },
  meetingCodeEncrypted: { type: String, select: false, default: null },
  meetingCodeAttempts: { type: Number, min: 0, max: 5, default: 0, select: false },
  meetingCodeLockedAt: { type: Date, default: null, select: false },
  meetingCodeVerifiedAt: { type: Date, default: null, select: false },
  checkedInAt: { type: Date, default: null },
  visitStartedAt: { type: Date, default: null },
  completedAt: { type: Date, default: null },
  // Deprecated legacy field. New workflows never store or return plaintext here.
  meetingCode: { type: String, select: false },
  paymentOrderReference: { type: String, select: false },
  // Absent only on legacy Phase 2 rows. Payment eligibility must require this snapshot.
  priceSnapshot: { type: priceSnapshotSchema, required: false, immutable: true },
}, { timestamps: true, autoIndex: false });

rekhaBookingSchema.index({ bookedBy: 1, createdAt: -1 });
rekhaBookingSchema.index({ patient: 1, date: 1 });
rekhaBookingSchema.index({ status: 1, expiresAt: 1, capacityReservationState: 1 });
rekhaBookingSchema.index({ status: 1, assignmentState: 1, capacityReservationState: 1, assignmentNextActionAt: 1 }, { name: 'ix_rekha_assignment_queue' });
rekhaBookingSchema.index({ bookedBy: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } });

export default mongoose.models.RekhaBooking || mongoose.model('RekhaBooking', rekhaBookingSchema);
