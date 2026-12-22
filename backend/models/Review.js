import mongoose from 'mongoose';

const reviewSchema = new mongoose.Schema({
  appointment: { type: mongoose.Schema.Types.ObjectId, ref: 'Appointment' },
  patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true },
  doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor', required: true },
  rating: { type: Number, required: true, min: 1, max: 5 },
  comment: String,
}, { timestamps: true });

// Legacy doctor-level reviews do not have an appointment.
reviewSchema.index({ appointment: 1 }, { unique: true, partialFilterExpression: { appointment: { $type: 'objectId' } } });

const Review = mongoose.model('Review', reviewSchema);
export default Review;