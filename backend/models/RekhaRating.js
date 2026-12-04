import mongoose from 'mongoose';

const rekhaRatingSchema = new mongoose.Schema({
  booking: { type: mongoose.Schema.Types.ObjectId, ref: 'RekhaBooking', required: true },
  direction: { type: String, enum: ['booker_to_helper', 'helper_to_family'], required: true },
  helper: { type: mongoose.Schema.Types.ObjectId, ref: 'Helper', required: true, index: true },
  patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true },
  raterUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  stars: { type: Number, required: true, min: 1, max: 5 },
  tags: { type: [{ type: String, trim: true, maxlength: 50 }], default: [] },
  comment: { type: String, trim: true, maxlength: 1000, default: '' },
}, { timestamps: true });

rekhaRatingSchema.index({ booking: 1, direction: 1 }, { unique: true });

export default mongoose.models.RekhaRating || mongoose.model('RekhaRating', rekhaRatingSchema);
