import mongoose from 'mongoose';

// One encrypted document per record keeps the 10 MiB upload limit within MongoDB's BSON limit.
const schema = new mongoose.Schema({
  _id: { type: String, required: true },
  ciphertext: { type: Buffer, required: true, select: false },
  iv: { type: Buffer, required: true, select: false },
  tag: { type: Buffer, required: true, select: false },
  contentType: { type: String, enum: ['application/pdf', 'image/jpeg', 'image/png'], required: true },
}, { timestamps: true });

export default mongoose.models.RekhaLocalPrivateDocument || mongoose.model('RekhaLocalPrivateDocument', schema);
