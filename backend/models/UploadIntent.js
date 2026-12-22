import mongoose from 'mongoose';

const uploadIntentSchema = new mongoose.Schema(
  {
    // Patient who owns this upload
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      required: true,
    },

    // Authenticated user who requested the upload
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    // Unique object key
    fileKey: {
      type: String,
      required: true,
      unique: true,
    },

    // file type
    contentType: {
      type: String,
      enum: [
        'application/pdf',
        'image/jpeg',
        'image/png',
      ],
      required: true,
    },

    originalFilename: { type: String, trim: true, maxlength: 180, default: '' },

    // Upload lifecycle status
    status: {
      type: String,
      enum: ['pending', 'attached'],
      default: 'pending',
    },


    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

// Quickly find a patient's upload intents
uploadIntentSchema.index({
  patient: 1,
  createdAt: -1,
});

// MongoDB automatically cleans up expired intents.
// Authorization must still check expiresAt and status.
uploadIntentSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0 }
);

const UploadIntent =
  mongoose.models.UploadIntent ||
  mongoose.model('UploadIntent', uploadIntentSchema);

export default UploadIntent;
