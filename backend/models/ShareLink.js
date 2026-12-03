
import mongoose from 'mongoose';

const shareLinkSchema = new mongoose.Schema(
  {
    // Store only the SHA-256 hash of the raw share token.
    tokenHash: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },

    // Patient who created and owns this share link.
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      required: true,
      index: true,
    },

    // Medical records accessible through this link.
    recordIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'MedicalRecord',
        required: true,
      },
    ],

    // Link is invalid after this timestamp.
    expiresAt: {
      type: Date,
      required: true,
    },

    // Maximum successful opens allowed for this link.
    maxOpens: {
      type: Number,
      required: true,
      min: 1,
      default: 1,
    },

    // Number of successful opens so far.
    opens: {
      type: Number,
      min: 0,
      default: 0,
    },

    // Optional label/note so the patient remembers who they shared this with.
    label: {
      type: String,
      trim: true,
      maxlength: 120,
      default: '',
    },

    // Optional SHA-256 hash of intended recipient canonical phone number.
    allowedPhoneHash: {
      type: String,
      default: '',
    },

    // Whether receiver may download or view-only.
    allowDownload: {
      type: Boolean,
      default: true,
    },

    // Explicit patient revocation timestamp.
    revokedAt: {
      type: Date,
      default: null,
    },

    revokedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },

    lastOpenedAt: {
      type: Date,
      default: null,
    },

    // Masked verified receiver phones for patient visibility.
    verifiedPhones: [
      {
        maskedPhone: { type: String },
        verifiedAt: { type: Date, default: Date.now },
      },
    ],
  },
  {
    timestamps: true,
  }
);

// Find a patient's share links efficiently.
shareLinkSchema.index({ patient: 1, createdAt: -1 });

// MongoDB removes expired links in the background.
// The controller must still check expiresAt before allowing access.
shareLinkSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0 }
);

const ShareLink =
  mongoose.models.ShareLink ||
  mongoose.model('ShareLink', shareLinkSchema);

export default ShareLink;
