import mongoose from 'mongoose';

const volunteerPushDeviceSchema = new mongoose.Schema({
  familyId: { type: String, required: true, unique: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  expoToken: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true },
  receiptId: String,
  receiptCheckAt: { type: Date, index: true },
});

volunteerPushDeviceSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('VolunteerPushDevice', volunteerPushDeviceSchema);
