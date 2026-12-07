import mongoose from 'mongoose';

const dispatchLogSchema = new mongoose.Schema(
  {
    volunteer: { type: mongoose.Schema.Types.ObjectId, ref: 'Volunteer', required: true },
    distanceKm: { type: Number, default: 0 },
    tierKm: { type: Number, required: true },
    channels: {
      inApp: {
        attempted: { type: Boolean, default: false },
        delivered: { type: Boolean, default: false },
        error: { type: String, default: '' },
      },
      sms: {
        attempted: { type: Boolean, default: false },
        delivered: { type: Boolean, default: false },
        error: { type: String, default: '' },
      },
      email: {
        attempted: { type: Boolean, default: false },
        delivered: { type: Boolean, default: false },
        error: { type: String, default: '' },
      },
    },
    notifiedAt: { type: Date, default: Date.now },
    action: {
      type: String,
      enum: ['Pending', 'Acknowledged', 'Accepted', 'Declined'],
      default: 'Pending',
    },
    actionAt: { type: Date, default: null },
    pushNotification: {
      nextAttemptAt: { type: Date, default: null },
      attempts: { type: Number, default: 0 },
    },
  },
  { _id: false }
);

const timelineEventSchema = new mongoose.Schema(
  {
    event: { type: String, required: true },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
    occurredAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const auditEventSchema = new mongoose.Schema(
  {
    event: { type: String, required: true },
    actorType: { type: String, enum: ['User', 'Guest', 'System'], required: true },
    actorRef: { type: mongoose.Schema.Types.ObjectId, default: null },
    actorRole: { type: String, default: '' },
    details: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const emergencyRequestSchema = new mongoose.Schema(
  {
    requesterType: {
      type: String,
      enum: ['User', 'Guest'],
      required: true,
    },
    requesterUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    requesterGuest: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GuestUser',
      default: null,
    },
    requesterName: {
      type: String,
      default: '',
    },
    requesterPhone: {
      type: String,
      default: '',
    },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        required: true,
      },
      coordinates: {
        type: [Number],
        required: true,
      },
    },
    resolvedAddress: {
      type: String,
      required: true,
    },
    manualAddress: {
      type: String,
      default: '',
    },
    medicalSummary: {
      type: String,
      default: '',
      maxlength: 600,
    },
    status: {
      type: String,
      enum: ['Created', 'Matched', 'Notified', 'Accepted', 'Escalated', 'Closed'],
      default: 'Created',
    },
    currentTier: {
      type: Number,
      default: 0,
    },
    matchedVolunteers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Volunteer' }],
    dispatchLogs: {
      type: [dispatchLogSchema],
      default: [],
    },
    acceptedVolunteer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Volunteer',
      default: null,
    },
    acceptedAt: {
      type: Date,
      default: null,
    },
    closedAt: {
      type: Date,
      default: null,
    },
    escalationTiers: {
      type: [Number],
      default: [5, 10, 20],
    },
    escalationHistory: {
      type: [timelineEventSchema],
      default: [],
    },
    idempotencyKey: {
      type: String,
      required: true,
      trim: true,
    },
    trackingKey: {
      type: String,
      default: '',
    },
    estimatedNotifiedCount: {
      type: Number,
      default: 0,
    },
    timeline: {
      type: [timelineEventSchema],
      default: [],
    },
    auditTrail: {
      type: [auditEventSchema],
      default: [],
    },
  },
  { timestamps: true }
);

emergencyRequestSchema.index({ location: '2dsphere' });
emergencyRequestSchema.index({ 'dispatchLogs.volunteer': 1, status: 1, createdAt: -1 });
emergencyRequestSchema.index({ status: 1, 'dispatchLogs.pushNotification.nextAttemptAt': 1 });
emergencyRequestSchema.index(
  { requesterUser: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { requesterUser: { $type: 'objectId' } } }
);
emergencyRequestSchema.index(
  { requesterGuest: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { requesterGuest: { $type: 'objectId' } } }
);

const EmergencyRequest = mongoose.model('EmergencyRequest', emergencyRequestSchema);

export default EmergencyRequest;
