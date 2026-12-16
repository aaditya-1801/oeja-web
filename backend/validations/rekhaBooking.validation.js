import Joi from 'joi';
import {
  REKHA_BOOKING_MODES,
  REKHA_SERVICE_TYPES,
  REKHA_TRAVEL_MODES,
} from '../constants/rekha.js';

export const slotsQuerySchema = Joi.object({
  hospitalId: Joi.string().hex().length(24).required(),
  date: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
  department: Joi.string().trim().min(1).max(100).required(),
  duration: Joi.string().valid('half_day', 'full_day').required(),
}).unknown(false);

const addressPointSchema = Joi.object({
  text: Joi.string().trim().max(300).allow('').default(''),
  locality: Joi.string().trim().max(120).allow('').default(''),
  lat: Joi.number().min(-90).max(90).allow(null),
  lng: Joi.number().min(-180).max(180).allow(null),
});

export const estimateRekhaPricingSchema = Joi.object({
  date: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
  slotStart: Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/).required(),
  offsetMinutes: Joi.number().integer().min(-840).max(840).default(330),
  expectedHours: Joi.number().min(1).max(24).required(),
  serviceType: Joi.string().valid(...REKHA_SERVICE_TYPES).default('hospital_visit'),
  addons: Joi.array().items(Joi.string().valid(...REKHA_SERVICE_TYPES)).default([]),
}).unknown(false);

export const createRekhaBookingSchema = Joi.object({
  patientId: Joi.string().hex().length(24).required(),
  hospitalId: Joi.string().hex().length(24).optional().allow('', null),
  hospitalName: Joi.string().trim().min(2).max(200).optional().allow('', null),
  department: Joi.string().trim().min(1).max(100).optional().default('General OPD'),
  date: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
  slotStart: Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/).required(),
  offsetMinutes: Joi.number().integer().min(-840).max(840),
  duration: Joi.string().valid('half_day', 'full_day', 'hourly').default('hourly'),
  expectedHours: Joi.number().min(1).max(24).when('duration', {
    is: 'hourly',
    then: Joi.required(),
    otherwise: Joi.optional(),
  }),
  serviceType: Joi.string().valid(...REKHA_SERVICE_TYPES).default('hospital_visit'),
  bookingMode: Joi.string().valid(...REKHA_BOOKING_MODES).default('scheduled'),
  lockTimeAt: Joi.date().iso().optional().allow(null),
  selectedHelperId: Joi.string().hex().length(24).optional().allow('', null),
  helperPreferences: Joi.object({
    ageMin: Joi.number().integer().min(18).max(80).allow(null).optional(),
    ageMax: Joi.number().integer().min(18).max(80).allow(null).optional(),
    gender: Joi.string().valid('Male', 'Female', 'Other', '').allow('').optional(),
    locality: Joi.string().trim().max(120).allow('').optional(),
    city: Joi.string().trim().max(100).allow('').optional(),
    usedFallback: Joi.boolean().optional(),
  }).optional(),
  pickupAddress: addressPointSchema.optional(),
  dropAddress: addressPointSchema.optional(),
  preferredTravelMode: Joi.string().valid(...REKHA_TRAVEL_MODES, '').optional().default(''),
  chatAuditConsent: Joi.boolean().optional().default(true),
  addons: Joi.array().items(Joi.string().valid(...REKHA_SERVICE_TYPES)).optional().default([]),
  reportAuthorization: Joi.object({
    signedAuthNote: Joi.string().trim().max(500).allow(''),
    signedAuthUrl: Joi.string().trim().max(500).allow(''),
    idDocUrl: Joi.string().trim().max(500).allow(''),
  }).optional(),
  notes: Joi.string().trim().max(1000).allow('').default(''),
}).custom((value, helpers) => {
  if (value.serviceType === 'hospital_visit' && !value.hospitalId && !String(value.hospitalName || '').trim()) {
    return helpers.message('Please enter the hospital or destination name.');
  }
  return value;
}).unknown(false);

export const grantFamilyAccessSchema = Joi.object({
  email: Joi.string().email().max(254).required(),
  canBook: Joi.boolean().default(false),
  canTrack: Joi.boolean().default(false),
  canView: Joi.boolean().default(false),
}).custom((value, helpers) => (value.canBook || value.canTrack || value.canView ? value : helpers.error('any.invalid'))).unknown(false);

export const updateFamilyAccessSchema = Joi.object({
  canBook: Joi.boolean().optional(),
  canTrack: Joi.boolean().optional(),
  canView: Joi.boolean().optional(),
}).min(1).unknown(false);

export const validateDate = (date) => {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
};
