import mongoose from 'mongoose';

const chatRetentionDays = Number(process.env.CHAT_RETENTION_DAYS || 60);

const chatMessageSchema = new mongoose.Schema(
  {
    session: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ChatSession',
      required: true,
      index: true,
    },
    sender: {
      type: String,
      enum: ['patient', 'assistant', 'system'],
      required: true,
    },
    content: {
      type: String,
      required: true,
      trim: true,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  { timestamps: true },
);

chatMessageSchema.index(
  { createdAt: 1 },
  {
    expireAfterSeconds: Math.max(1, chatRetentionDays) * 24 * 60 * 60,
  },
);

export default mongoose.model('ChatMessage', chatMessageSchema);
