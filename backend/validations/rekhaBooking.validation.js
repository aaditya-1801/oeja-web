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
  hospitalId: Joi.string().hex().length(24).allow('', null),
  manualHospital: Joi.object({
    name: Joi.string().trim().max(160).required(),
    address: Joi.object({
      line1: Joi.string().trim().max(300).required(),
      city: Joi.string().trim().max(100).required(),
      state: Joi.string().trim().max(100).required(),
      pinCode: Joi.string().trim().max(12).required(),
    }).required(),
  }),
  department: Joi.string().trim().min(1).max(100).when('duration', {
    is: 'hourly',
    then: Joi.optional().default('General OPD'),
    otherwise: Joi.required(),
  }),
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
  pickupAddress: addressPointSchema.optional(),
  dropAddress: addressPointSchema.optional(),
  preferredTravelMode: Joi.string().valid(...REKHA_TRAVEL_MODES, '').optional().default(''),
  addons: Joi.array().items(Joi.string().valid(...REKHA_SERVICE_TYPES)).optional().default([]),
  reportAuthorization: Joi.object({
    signedAuthNote: Joi.string().trim().max(500).allow(''),
    signedAuthUrl: Joi.string().trim().max(500).allow(''),
    idDocUrl: Joi.string().trim().max(500).allow(''),
  }).optional(),
  notes: Joi.string().trim().max(1000).allow('').default(''),
}).unknown(false).custom((booking, helpers) => {
  if (booking.manualHospital) {
    if (booking.hospitalId) return helpers.message({ custom: 'Choose a listed hospital or enter a hospital manually.' });
    if (booking.duration !== 'hourly' || booking.serviceType === 'park_walk') {
      return helpers.message({ custom: 'A manually entered hospital requires an hourly hospital visit or report pickup.' });
    }
  } else if (!booking.hospitalId && (booking.serviceType === 'hospital_visit' || (booking.duration !== 'hourly' && booking.expectedHours == null))) {
    return helpers.message({ custom: 'Choose a hospital or enter its name and address.' });
  }
  if (booking.serviceType === 'report_pickup') {
    if (!booking.hospitalId && !booking.manualHospital) return helpers.message({ custom: 'Choose the hospital or lab where reports will be collected.' });
    if (!booking.dropAddress?.text) return helpers.message({ custom: 'Enter the report delivery address.' });
  }
  if (booking.serviceType === 'park_walk') {
    if (!booking.pickupAddress?.text) return helpers.message({ custom: 'Enter the park or meeting address.' });
    if (booking.hospitalId) return helpers.message({ custom: 'Choose a park or meeting address for the walk.' });
  }
  if (booking.serviceType !== 'hospital_visit' && booking.duration !== 'hourly') return helpers.message({ custom: 'This service is booked by the hour.' });
  return booking;
});

export const grantFamilyAccessSchema = Joi.object({
  email: Joi.string().email().max(254).required(),
  canBook: Joi.boolean().default(false),
  canTrack: Joi.boolean().default(false),
  canView: Joi.any().strip(), // Accept legacy client payloads without granting record access.
}).unknown(false);

export const updateFamilyAccessSchema = Joi.object({
  canBook: Joi.boolean().required(),
  canTrack: Joi.boolean().required(),
  canView: Joi.any().strip(), // Accept legacy client payloads without granting record access.
}).unknown(false);

export const validateDate = (date) => {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
};
