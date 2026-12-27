import mongoose from 'mongoose';

const appointmentSchema = new mongoose.Schema({
  patient: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Patient',
    required: false,   // now optional — either patient or guestUser will be set
  },
  guestUser: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'GuestUser',
    required: false,
  },
  doctor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Doctor',
    required: true,
  },
  date: { type: Date, required: true },
  timeSlot: { type: String, required: true },
  mode: { type: String, enum: ['Online', 'Offline'], default: 'Offline' },
  completedAt: Date,
  feedbackDismissed: Boolean,
  visitStartedAt: Date,
  reminderSentAt: { type: Date, default: null }, // online attendees and clinic doctors
  clinicReminder4hSentAt: { type: Date, default: null },
  clinicReminder1hSentAt: { type: Date, default: null },
  symptoms: { type: String, default: '' },          // added for AskDoc flow
  meetingLink: { type: String, default: '' },       // generated after doctor selection
  meetingId: { type: String, default: '' },
  startUrl: { type: String, default: '', select: false },
  zoomProvisioningUntil: { type: Date, select: false },
  password: { type: String, default: '' },
  provider: { type: String, default: 'zoom' },
  testName: { type: String },
  consultationFee: { type: Number }, // Price at booking for scheduled appointments and AskDoc
  durationMinutes: { type: Number, enum: [5, 10, 15] },
  paymentVerified: { type: Boolean, default: false },
  zoomWatchUntil: { type: Date, select: false },
  zoomCheckAt: { type: Date, select: false },
  zoomEndsAt: Date,
  zoomEndedAt: Date,
  approvalDueAt: { type: Date, select: false },
  approvalSentAt: { type: Date, select: false },
  approvalAttempts: { type: Number, select: false },
  confirmationDueAt: { type: Date, select: false },
  confirmationSentAt: { type: Date, select: false },
  confirmationAttempts: { type: Number, select: false },
  completionDueAt: { type: Date, select: false },
  completionSentAt: { type: Date, select: false },
  completionAttempts: { type: Number, select: false },
  // Simulation only. This is never a payment-provider capture or proof of a real charge.
  demoPayment: {
    type: new mongoose.Schema({
      reference: { type: String, required: true },
      method: { type: String, enum: ['upi', 'card', 'netbanking', 'cash', 'free'], required: true },
      amount: { type: Number, required: true, min: 0 },
      completedAt: { type: Date, required: true },
    }, { _id: false }),
    default: undefined,
  },
  baseConsultationFee: { type: Number, min: 0 },
  additionalConsultationFee: { type: Number, min: 0 },
  status: {
    type: String,
    enum: ['Scheduled', 'Accepted', 'Rejected', 'Completed', 'Cancelled'],
    default: 'Scheduled',
  },
}, { timestamps: true });

// One active appointment per doctor, day and slot, whatever the mode: two patients can never hold the same slot,
// even if they confirm at the same instant. (Cancelled / rejected / completed ones free the slot.)
appointmentSchema.index(
  { doctor: 1, date: 1, timeSlot: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ['Scheduled', 'Accepted'] } } }
);

appointmentSchema.index({ zoomCheckAt: 1 }, { sparse: true });
appointmentSchema.index({ approvalDueAt: 1 }, { sparse: true });
appointmentSchema.index({ confirmationDueAt: 1 }, { sparse: true });
appointmentSchema.index({ completionDueAt: 1 }, { sparse: true });

export default mongoose.model('Appointment', appointmentSchema);