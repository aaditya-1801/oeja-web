import mongoose from 'mongoose';

const paymentSchema = new mongoose.Schema({
  patient: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'Patient', 
    required: false   // optional — either patient or guestUser will be set
  },
  guestUser: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'GuestUser', 
    required: false 
  },
  appointment: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'Appointment', 
    required: false 
  },
  amount: { type: Number, required: true },
  currency: { type: String, default: 'INR' },
  razorpayOrderId: { type: String, required: true },
  razorpayPaymentId: { type: String },
  status: { 
    type: String, 
    enum: ['Pending', 'Completed', 'Failed'], 
    default: 'Pending' 
  }
}, { timestamps: true });

export default mongoose.model('Payment', paymentSchema);