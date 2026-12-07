import mongoose from 'mongoose';

const { Schema } = mongoose;
const reportSchema = new Schema({
  fileKey: { type: String, required: true, select: false },
  mimeType: { type: String, required: true },
  uploadedAt: { type: Date, required: true },
}, { _id: false });

const labBookingSchema = new Schema({
  lab: { type: Schema.Types.ObjectId, ref: 'Partner', required: true },
  requestKey: { type: String, required: true },
  reference: { type: String, required: true },
  testName: { type: String, required: true },
  collectionMode: { type: String, enum: ['walk-in', 'home'], required: true },
  collectionAddress: String,
  scheduledAt: { type: Date, required: true },
  status: { type: String, enum: ['new', 'accepted', 'progress', 'done', 'declined'], default: 'new' },
  report: reportSchema,
}, { timestamps: true });

labBookingSchema.index({ lab: 1, requestKey: 1 }, { unique: true });
labBookingSchema.index({ lab: 1, status: 1, scheduledAt: 1 });

export default mongoose.model('LabBooking', labBookingSchema);
