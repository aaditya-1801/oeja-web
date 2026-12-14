import mongoose from 'mongoose';
import {
  REKHA_BOOKING_MODES,
  REKHA_SERVICE_TYPES,
  REKHA_TRAVEL_MODES,
  REKHA_VISIT_STATUSES,
} from '../constants/rekha.js';

const priceComponentSchema = new mongoose.Schema({
  code: {
    type: String,
    enum: [
      'REKHA_HALF',
      'REKHA_FULL',
      'REKHA_HOURLY_UPFRONT',
      'REKHA_HOURLY_BALANCE',
      'REKHA_ADDON',
      'REKHA_TRIP_PROTECTION',
    ],
    required: true,
    immutable: true,
  },
  label: { type: String, trim: true, maxlength: 120, immutable: true },
  amountPaise: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
}, { _id: false });

const optionalSafeInt = (value) => value == null || Number.isSafeInteger(value);

const priceSnapshotSchema = new mongoose.Schema({
  pricingConfigVersion: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
  pricingModel: { type: String, enum: ['package', 'hourly_v2'], immutable: true },
  components: { type: [priceComponentSchema], required: true, immutable: true },
  totalAmountPaise: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
  estimatedFullTotalPaise: { type: Number, min: 1, validate: optionalSafeInt, immutable: true },
  upfrontHoursCharged: { type: Number, min: 0, immutable: true },
  tripProtectionFeePaise: { type: Number, min: 0, validate: optionalSafeInt, immutable: true },
  currency: { type: String, enum: ['INR'], required: true, default: 'INR', immutable: true },
  refundPolicyVersion: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
}, { _id: false, strict: 'throw' });

const addressPointSchema = new mongoose.Schema({
  text: { type: String, trim: true, maxlength: 300, default: '' },
  locality: { type: String, trim: true, maxlength: 120, default: '' },
  lat: { type: Number, default: null },
  lng: { type: Number, default: null },
}, { _id: false });

const rekhaBookingSchema = new mongoose.Schema({
  patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, immutable: true },
  bookedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  hospital: { type: mongoose.Schema.Types.ObjectId, ref: 'Hospital', required: false, default: null, immutable: true },
  hospitalName: { type: String, trim: true, maxlength: 200, default: '', immutable: true },
  department: { type: String, required: false, trim: true, maxlength: 100, default: 'General OPD', immutable: true },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/, immutable: true },
  slotStart: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/, immutable: true },
  slotOffsetMinutes: { type: Number, min: -840, max: 840, default: 330, immutable: true },
  durationCode: { type: String, enum: ['half_day', 'full_day', 'hourly'], required: true, immutable: true },
  durationMinutes: { type: Number, min: 1, required: true, immutable: true },
  notes: { type: String, trim: true, maxlength: 1000, default: '', immutable: true },

  // ── Blueprint Service, Route, Mode & Worker Selection ─────────────────────
  serviceType: { type: String, enum: REKHA_SERVICE_TYPES, default: 'hospital_visit', immutable: true },
  bookingMode: { type: String, enum: REKHA_BOOKING_MODES, default: 'scheduled', immutable: true },
  expectedHours: { type: Number, min: 1, max: 24, default: null, immutable: true },
  lockTimeAt: { type: Date, default: null },
  pickupAddress: { type: addressPointSchema, default: () => ({}) },
  dropAddress: { type: addressPointSchema, default: () => ({}) },
  preferredTravelMode: { type: String, enum: [...REKHA_TRAVEL_MODES, ''], default: '' },
  patientSnapshot: {
    age: { type: Number, min: 0, max: 130, default: null },
    mobilityNeeds: { type: String, default: '' },
    languagePreference: { type: String, default: '' },
    healthNotes: { type: String, maxlength: 1000, default: '' },
    emergencyContact: {
      name: { type: String, default: '' },
      phone: { type: String, default: '' },
    },
    smsUpdatesPhone: { type: String, default: '' },
  },
  selectedHelper: { type: mongoose.Schema.Types.ObjectId, ref: 'Helper', default: null },
  helperPreferences: {
    ageMin: { type: Number, min: 18, max: 80, default: null },
    ageMax: { type: Number, min: 18, max: 80, default: null },
    gender: { type: String, enum: ['Male', 'Female', 'Other', ''], default: '' },
    locality: { type: String, trim: true, maxlength: 120, default: '' },
    city: { type: String, trim: true, maxlength: 100, default: '' },
    usedFallback: { type: Boolean, default: false },
  },
  workerAcceptedAt: { type: Date, default: null },
  addons: [{
    code: { type: String, trim: true, maxlength: 60 },
    label: { type: String, trim: true, maxlength: 120 },
    amountPaise: { type: Number, min: 0, validate: Number.isSafeInteger },
  }],
  reportAuthorization: {
    signedAuthNote: { type: String, trim: true, maxlength: 500, default: '' },
    signedAuthUrl: { type: String, trim: true, maxlength: 500, default: '' },
    idDocUrl: { type: String, trim: true, maxlength: 500, default: '' },
    uploadedAt: { type: Date, default: null },
    verifiedByOps: { type: Boolean, default: false },
  },

  // ── Auditable Live Chat Session & Patient Consent (Rekha V2) ──────────────
  broadcastMode: { type: Boolean, default: false },
  chatAuditConsent: {
    consented: { type: Boolean, default: false },
    consentedAt: { type: Date, default: null },
    version: { type: String, trim: true, maxlength: 60, default: 'rekha-chat-audit-v1' },
  },
  chatSession: {
    status: { type: String, enum: ['open', 'closed'], default: 'open' },
    openedAt: { type: Date, default: null },
    helperClosedAt: { type: Date, default: null },
    helperClosedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    bookerClosedAt: { type: Date, default: null },
    bookerClosedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    closedAt: { type: Date, default: null },
  },

  // ── Core Booking, Capacity & Assignment State ─────────────────────────────
  status: { type: String, enum: ['pending_payment', 'confirmed', 'cancelled', 'expired', 'unfulfilled'], default: 'pending_payment' },
  expiresAt: { type: Date, default: null },
  idempotencyKey: { type: String, select: false, immutable: true },
  requestFingerprint: { type: String, select: false, immutable: true },
  reservationLeaseUntil: { type: Date, default: null },
  reservedSlotKeys: [{ slotStart: { type: String, required: true }, offsetMinutes: { type: Number }, departmentKey: { type: String, required: true } }],
  capacityReservationState: { type: String, enum: ['reserving', 'held', 'compensating', 'releasing', 'released'], default: 'reserving' },
  reservationFailureCode: { type: String, default: '' },
  helper: { type: mongoose.Schema.Types.ObjectId, ref: 'Helper', default: null },
  assignmentState: { type: String, enum: ['not_started', 'pending', 'offered', 'assigned', 'unfulfilled'], default: 'not_started' },
  assignmentOfferCount: { type: Number, min: 0, max: 3, default: 0 },
  activeAssignmentOffer: { type: mongoose.Schema.Types.ObjectId, ref: 'RekhaAssignmentOffer', default: null },
  assignmentNextActionAt: { type: Date, default: null },
  assignmentRequestId: { type: String, maxlength: 128, default: '' },

  // ── Live Visit Lifecycle, Travel Log, Timer & Insurance ───────────────────
  visitStatus: { type: String, enum: REKHA_VISIT_STATUSES, default: 'unassigned' },
  assignedAt: { type: Date, default: null },
  meetingCodeHash: { type: String, select: false, default: null },
  meetingCodeEncrypted: { type: String, select: false, default: null },
  meetingCodeAttempts: { type: Number, min: 0, max: 5, default: 0, select: false },
  meetingCodeLockedAt: { type: Date, default: null, select: false },
  meetingCodeVerifiedAt: { type: Date, default: null, select: false },
  checkedInAt: { type: Date, default: null },
  visitStartedAt: { type: Date, default: null },
  completedAt: { type: Date, default: null },
  jobClosure: {
    requestedAt: { type: Date, default: null },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    autoCloseAt: { type: Date, default: null },
    reminder15mSentAt: { type: Date, default: null },
    reminder2hSentAt: { type: Date, default: null },
    confirmedAt: { type: Date, default: null },
    confirmedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    confirmationMode: {
      type: String,
      enum: ['booker_confirmed', 'auto_confirmed_24h', 'admin_resolved', ''],
      default: '',
    },
    disputedAt: { type: Date, default: null },
    disputedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    disputeReason: { type: String, trim: true, maxlength: 1000, default: '' },
    disputeComplaintId: { type: mongoose.Schema.Types.ObjectId, ref: 'RekhaComplaint', default: null },
  },
  travelLog: {
    mode: { type: String, enum: [...REKHA_TRAVEL_MODES, ''], default: '' },
    vehicleNumber: { type: String, trim: true, maxlength: 40, default: '' },
    paidDirectlyByFamily: { type: Boolean, default: true },
    loggedAt: { type: Date, default: null },
    loggedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  tripTimer: {
    startedAt: { type: Date, default: null },
    endedAt: { type: Date, default: null },
    elapsedMinutes: { type: Number, min: 0, default: 0 },
    lastKnownGps: {
      lat: { type: Number, default: null },
      lng: { type: Number, default: null },
      updatedAt: { type: Date, default: null },
    },
  },
  insurance: {
    coverStatus: { type: String, enum: ['inactive', 'active', 'closed', 'claim_open'], default: 'inactive' },
    policyReference: { type: String, default: '' },
    providerName: { type: String, default: '' },
    coverOnAt: { type: Date, default: null },
    coverOffAt: { type: Date, default: null },
    tripProtectionFeePaise: { type: Number, min: 0, default: 0 },
  },

  // ── Long Bookings (>8 hrs) & Emergencies ──────────────────────────────────
  shiftCount: { type: Number, min: 1, default: 1 },
  activeShift: { type: mongoose.Schema.Types.ObjectId, ref: 'RekhaShift', default: null },
  shiftAlertSentAt: { type: Date, default: null },
  hasActiveEmergency: { type: Boolean, default: false },

  // ── Post-Trip Final Itemized Bill & ABHA / Vault Loop ─────────────────────
  finalBill: {
    computedAt: { type: Date, default: null },
    bookedHours: { type: Number, default: 0 },
    actualMinutes: { type: Number, default: 0 },
    graceMinutesApplied: { type: Number, default: 0 },
    extraHalfHourBlocks: { type: Number, default: 0 },
    billableMinutes: { type: Number, default: 0 },
    dayMinutes: { type: Number, default: 0 },
    nightMinutes: { type: Number, default: 0 },
    serviceFeePaise: { type: Number, default: 0 },
    addonsPaise: { type: Number, default: 0 },
    tripProtectionFeePaise: { type: Number, default: 0 },
    totalAmountPaise: { type: Number, default: 0 },
    upfrontPaidPaise: { type: Number, default: 0 },
    balanceDuePaise: { type: Number, default: 0 },
    refundDuePaise: { type: Number, default: 0 },
    balancePaymentStatus: { type: String, enum: ['not_required', 'pending', 'paid'], default: 'not_required' },
    balancePaidAt: { type: Date, default: null },
    platformFeePaise: { type: Number, default: 0 },
    workerGrossPaise: { type: Number, default: 0 },
    workerNetPaise: { type: Number, default: 0 },
  },
  abhaSync: {
    synced: { type: Boolean, default: false },
    consentGiven: { type: Boolean, default: false },
    consentAt: { type: Date, default: null },
    syncedAt: { type: Date, default: null },
    recordIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'MedicalRecord' }],
    oejaScanQueued: { type: Boolean, default: false },
  },

  // Deprecated legacy field. New workflows never store or return plaintext here.
  meetingCode: { type: String, select: false },
  paymentOrderReference: { type: String, select: false },
  balancePaymentOrderReference: { type: String, select: false },
  // Absent only on legacy Phase 2 rows. Payment eligibility must require this snapshot.
  priceSnapshot: { type: priceSnapshotSchema, required: false, immutable: true },
}, { timestamps: true, autoIndex: false });

rekhaBookingSchema.index({ bookedBy: 1, createdAt: -1 });
rekhaBookingSchema.index({ patient: 1, date: 1 });
rekhaBookingSchema.index({ helper: 1, status: 1, visitStatus: 1 });
rekhaBookingSchema.index({ status: 1, expiresAt: 1, capacityReservationState: 1 });
rekhaBookingSchema.index({ status: 1, assignmentState: 1, capacityReservationState: 1, assignmentNextActionAt: 1 }, { name: 'ix_rekha_assignment_queue' });
rekhaBookingSchema.index({ bookedBy: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } });

export default mongoose.models.RekhaBooking || mongoose.model('RekhaBooking', rekhaBookingSchema);
