import mongoose from 'mongoose';

const chatSessionSchema = new mongoose.Schema(
  {
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      required: true,
    },
    title: {
      type: String,
      default: 'Health Assistant Chat',
    },
    status: {
      type: String,
      enum: ['active', 'closed'],
      default: 'active',
    },
    summary: {
      type: String,
      default: '',
    },
    totalMessages: {
      type: Number,
      default: 0,
    },
    lastMessageAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true },
);

export default mongoose.model('ChatSession', chatSessionSchema);
