import mongoose from 'mongoose';
import { REKHA_SERVICE_TYPES } from '../constants/rekha.js';

const helperDocumentSchema = new mongoose.Schema({
  documentType: {
    type: String,
    enum: ['Kyc', 'PoliceVerification'],
    required: true,
  },
  objectKey: { type: String, required: true, select: false },
  originalName: { type: String, required: true },
  contentType: { type: String, enum: ['application/pdf', 'image/jpeg', 'image/png'], required: true },
  size: { type: Number, required: true, min: 1 },
  submittedAt: { type: Date, default: Date.now },
}, { _id: false });

const helperSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    unique: true,
    index: true,
  },
  verificationStatus: {
    type: String,
    enum: ['Pending', 'Approved', 'Rejected'],
    default: 'Pending',
    index: true,
  },
  documents: {
    type: [helperDocumentSchema],
    default: [],
    validate: {
      validator(documents) {
        const types = documents.map((document) => document.documentType);
        return new Set(types).size === types.length;
      },
      message: 'Each Helper verification document type may only be submitted once.',
    },
  },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  reviewedAt: { type: Date, default: null },
  rejectionReason: { type: String, trim: true, maxlength: 500, default: '' },

  // ── Blueprint Public Profile (Home address & phone NEVER exposed) ─────────
  photoUrl: { type: String, trim: true, maxlength: 500, default: '' },
  gender: { type: String, enum: ['Male', 'Female', 'Other', ''], default: '' },
  locality: { type: String, trim: true, maxlength: 120, default: '' },
  city: { type: String, trim: true, maxlength: 100, default: '' },
  privateAddress: { type: String, trim: true, maxlength: 300, default: '', select: false },
  languages: { type: [{ type: String, trim: true, maxlength: 40 }], default: [] },
  skills: { type: [{ type: String, trim: true, maxlength: 60 }], default: [] },
  bio: { type: String, trim: true, maxlength: 500, default: '' },

  // ── Per-Service Ops Approval & Availability ───────────────────────────────
  requestedServices: {
    type: [{ type: String, enum: REKHA_SERVICE_TYPES }],
    default: () => ['hospital_visit'],
  },
  approvedServices: {
    type: [{ type: String, enum: REKHA_SERVICE_TYPES }],
    default: [],
  },
  approvedServicesExplicit: { type: Boolean, default: false },
  trainingCompleted: { type: Boolean, default: false },
  trainingCompletedAt: { type: Date, default: null },
  serviceArea: {
    radiusKm: { type: Number, min: 1, max: 100, default: 15 },
    localities: { type: [{ type: String, trim: true, maxlength: 100 }], default: [] },
    linkedHospitals: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Hospital' }],
  },
  workingHours: {
    restrictRequests: { type: Boolean, default: undefined },
    start: { type: String, default: '07:00' },
    end: { type: String, default: '21:00' },
    daysOfWeek: { type: [Number], default: () => [0, 1, 2, 3, 4, 5, 6] },
  },
  isOnline: { type: Boolean, default: false, index: true },
  currentLocation: {
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
    updatedAt: { type: Date, default: null },
  },

  // ── Trust, Ratings & Oeja Hero Recognition ────────────────────────────────
  ratingAvg: { type: Number, min: 0, max: 5, default: 0 },
  ratingCount: { type: Number, min: 0, default: 0 },
  completedTripsCount: { type: Number, min: 0, default: 0 },
  isOejaHero: { type: Boolean, default: false },
  heroReason: { type: String, trim: true, maxlength: 300, default: '' },
  heroApprovedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  heroApprovedAt: { type: Date, default: null },

  // ── Shift Cooldown (5-hr Mandatory Break) & Penalties ─────────────────────
  breakUntil: { type: Date, default: null },
  activeShiftBooking: { type: mongoose.Schema.Types.ObjectId, ref: 'RekhaBooking', default: null },
  penaltyBalancePaise: { type: Number, min: 0, default: 0 },

  // ── Worker Welfare Beyond the Trip (Slide 8: e-Shram + Ayushman Bharat) ───
  welfare: {
    eShramId: { type: String, trim: true, maxlength: 64, default: '' },
    eShramVerified: { type: Boolean, default: false },
    pmJayStatus: { type: String, enum: ['not_enrolled', 'pending', 'enrolled'], default: 'not_enrolled' },
    stateRolloutNote: { type: String, trim: true, maxlength: 200, default: '' },
  },
}, { timestamps: true });

helperSchema.index({ verificationStatus: 1, isOnline: 1, approvedServices: 1 });
helperSchema.index({ locality: 1, city: 1 });

const Helper = mongoose.models.Helper || mongoose.model('Helper', helperSchema);

export default Helper;
