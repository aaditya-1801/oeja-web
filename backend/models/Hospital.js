import mongoose from 'mongoose';
import { SHARED_CAPACITY_DEPARTMENT_KEY } from '../constants/rekha.js';

const timeIntervalSchema = new mongoose.Schema({
  start: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
  end: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
}, { _id: false });

const hospitalSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 160 },
  address: {
    line1: { type: String, required: true, trim: true, maxlength: 200 },
    line2: { type: String, trim: true, maxlength: 200, default: '' },
    city: { type: String, required: true, trim: true, maxlength: 100 },
    state: { type: String, required: true, trim: true, maxlength: 100 },
    pinCode: { type: String, required: true, trim: true, maxlength: 12 },
    country: { type: String, trim: true, default: 'India' },
  },
  // Optional: facilities created from a partner registration have no coordinates until an admin adds them.
  location: {
    type: { type: String, enum: ['Point'] },
    coordinates: {
      type: [Number],
      default: undefined,
      validate: { validator: (coordinates) => coordinates === undefined || (coordinates.length === 2 && coordinates[0] >= -180 && coordinates[0] <= 180 && coordinates[1] >= -90 && coordinates[1] <= 90), message: 'Location must contain [longitude, latitude].' },
    },
  },
  // Which kind of partner this facility came from (every partner type gets a facility record).
  partnerType: { type: String, enum: ['Hospital', 'Clinic', 'Pharmacy', 'Lab', 'Ambulance', 'Chemist'], default: undefined },
  timeZone: { type: String, required: true, trim: true, maxlength: 64 },
  departments: [{ name: { type: String, required: true, trim: true, maxlength: 100, validate: { validator: (value) => value?.toLowerCase() !== SHARED_CAPACITY_DEPARTMENT_KEY, message: 'This department name is reserved for shared Rekha capacity.' } }, enabled: { type: Boolean, default: true } }],
  opdHours: [{
    dayOfWeek: { type: Number, required: true, min: 0, max: 6 },
    intervals: { type: [timeIntervalSchema], default: [] },
  }],
  gates: [{ type: String, trim: true, maxlength: 100 }],
  rekhaEnabled: { type: Boolean, default: false },
  hfrId: { type: String, trim: true, maxlength: 100, default: '' },
  partner: { type: mongoose.Schema.Types.ObjectId, ref: 'Partner', default: null },
  bookingConfig: {
    slotIntervalMinutes: { type: Number, min: 1 },
    defaultSlotCapacity: { type: Number, min: 1 },
    departmentCapacities: [{ departmentName: { type: String, required: true, validate: { validator: (value) => value?.toLowerCase() !== SHARED_CAPACITY_DEPARTMENT_KEY, message: 'This department name is reserved for shared Rekha capacity.' } }, capacity: { type: Number, required: true, min: 1 } }],
    visitDurations: [{ code: { type: String, enum: ['half_day', 'full_day'], required: true }, label: { type: String, required: true, trim: true }, minutes: { type: Number, required: true, min: 1 } }],
  },
  bookingActivitySeq: { type: Number, default: 0, select: false },
  bookingReservations: [{
    bookingId: { type: mongoose.Schema.Types.ObjectId, required: true },
    leaseUntil: { type: Date, required: true },
  }],
  auditOutbox: [{
    _id: { type: mongoose.Schema.Types.ObjectId, required: true },
    adminActorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    action: { type: String, enum: ['HOSPITAL_CREATED', 'HOSPITAL_UPDATED', 'REKHA_ENABLED', 'REKHA_DISABLED'], required: true },
    requestId: { type: String, required: true, maxlength: 128 },
    occurredAt: { type: Date, required: true },
    changedFields: [{ type: String, enum: ['name', 'address', 'location', 'timeZone', 'departments', 'opdHours', 'gates', 'rekhaEnabled', 'hfrId', 'partner', 'bookingConfig'] }],
  }],
}, { timestamps: true });

hospitalSchema.path('auditOutbox').options.select = false;
hospitalSchema.path('bookingReservations').options.select = false;

hospitalSchema.index({ rekhaEnabled: 1, name: 1 });
hospitalSchema.index({ partner: 1 });
hospitalSchema.index({ location: '2dsphere' });
hospitalSchema.index({ name: 'text', 'departments.name': 'text', 'address.city': 'text', 'address.state': 'text' });

export default mongoose.models.Hospital || mongoose.model('Hospital', hospitalSchema);
