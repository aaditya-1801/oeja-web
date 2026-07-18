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
  symptoms: { type: String, default: '' },          // added for AskDoc flow
  meetingLink: { type: String, default: '' },       // generated after doctor selection
  meetingId: { type: String, default: '' },
  startUrl: { type: String, default: '' },
  password: { type: String, default: '' },
  provider: { type: String, default: 'zoom' },
  testName: { type: String },
  status: {
    type: String,
    enum: ['Scheduled', 'Accepted', 'Rejected', 'Completed', 'Cancelled'],
    default: 'Scheduled',
  },
}, { timestamps: true });

export default mongoose.model('Appointment', appointmentSchema);