import mongoose from 'mongoose';

const volunteerSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    isAvailable: {
      type: Boolean,
      default: false,
    },
    availabilityUpdatedAt: {
      type: Date,
      default: Date.now,
    },
    notificationPreferences: {
      smsEnabled: { type: Boolean, default: true },
      emailEnabled: { type: Boolean, default: true },
      inAppEnabled: { type: Boolean, default: true },
    },
    contact: {
      phone: { type: String, default: '' },
      email: { type: String, default: '' },
    },
    skillTags: {
      type: [String],
      default: [],
    },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point',
      },
      coordinates: {
        type: [Number],
        default: [0, 0],
      },
    },
    lastLocationUpdatedAt: {
      type: Date,
      default: null,
    },
    isOnAssignment: {
      type: Boolean,
      default: false,
    },
    activeEmergency: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'EmergencyRequest',
      default: null,
    },
  },
  { timestamps: true }
);

volunteerSchema.index({ location: '2dsphere' });

const Volunteer = mongoose.model('Volunteer', volunteerSchema);

export default Volunteer;
