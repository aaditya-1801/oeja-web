import mongoose from 'mongoose';

const appointmentSchema = new mongoose.Schema({
  patient: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'Patient', 
    required: true 
  },
  doctor: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'Doctor', 
    required: true 
  },
  date: { 
    type: Date, 
    required: true 
  },
  timeSlot: { 
    type: String, 
    required: true 
  },
  testName: { 
    type: String // Optional: if booking a specific lab test
  },
  status: {
    type: String,
    // This enum array MUST contain exactly the strings you send from Postman
    enum: ['Scheduled', 'Accepted', 'Rejected', 'Completed', 'Cancelled'],
    default: 'Scheduled'
  }
}, { timestamps: true });

export default mongoose.model('Appointment', appointmentSchema);