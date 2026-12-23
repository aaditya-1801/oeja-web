import Joi from 'joi';
import { REKHA_BOOKING_MODES, REKHA_SERVICE_TYPES } from '../constants/rekha.js';

export const workerAvailabilityQuerySchema = Joi.object({
  serviceType: Joi.string().valid(...REKHA_SERVICE_TYPES).required(),
  bookingMode: Joi.string().valid(...REKHA_BOOKING_MODES).default('scheduled'),
  date: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
  slotStart: Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/).required(),
  slotOffsetMinutes: Joi.number().integer().min(-840).max(840).required(),
  durationMinutes: Joi.number().integer().min(1).max(1440).required(),
  city: Joi.string().trim().max(100).allow(''),
  locality: Joi.string().trim().max(120).allow(''),
  language: Joi.string().trim().max(40).allow(''),
  gender: Joi.string().valid('Male', 'Female', 'Other', ''),
}).unknown(false);

const personName = Joi.string().trim().min(1).max(100).required();

export const helperRegistrationSchema = Joi.object({
  firstName: personName,
  lastName: personName,
  email: Joi.string().trim().email().lowercase().max(254).required(),
  password: Joi.string().min(8).max(128).required(),
  phone: Joi.string().trim().pattern(/^[0-9]{10}$/).required(),
  gender: Joi.string().valid('Male', 'Female', 'Other', '').optional(),
  locality: Joi.string().trim().max(120).optional().allow(''),
  city: Joi.string().trim().max(100).optional().allow(''),
  privateAddress: Joi.string().trim().max(300).optional().allow(''),
  languages: Joi.alternatives().try(Joi.array().items(Joi.string().trim().max(40)), Joi.string().trim().max(200)).optional(),
  skills: Joi.alternatives().try(Joi.array().items(Joi.string().trim().max(60)), Joi.string().trim().max(300)).optional(),
  requestedServices: Joi.alternatives().try(
    Joi.array().items(Joi.string().valid(...REKHA_SERVICE_TYPES)),
    Joi.string().trim().max(200),
  ).optional(),
});

export const helperProfileUpdateSchema = Joi.object({
  photoUrl: Joi.string().trim().max(500).allow(''),
  gender: Joi.string().valid('Male', 'Female', 'Other', ''),
  locality: Joi.string().trim().max(120).allow(''),
  city: Joi.string().trim().max(100).allow(''),
  privateAddress: Joi.string().trim().max(300).allow(''),
  languages: Joi.array().items(Joi.string().trim().min(1).max(40)).max(10),
  skills: Joi.array().items(Joi.string().trim().min(1).max(60)).max(15),
  bio: Joi.string().trim().max(500).allow(''),
  requestedServices: Joi.array().items(Joi.string().valid(...REKHA_SERVICE_TYPES)).min(1),
  trainingCompleted: Joi.boolean(),
  serviceArea: Joi.object({
    radiusKm: Joi.number().min(1).max(100),
    localities: Joi.array().items(Joi.string().trim().max(100)).max(20),
    linkedHospitals: Joi.array().items(Joi.string().hex().length(24)).max(20),
  }),
  workingHours: Joi.object({
    restrictRequests: Joi.boolean(),
    start: Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/),
    end: Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/),
    daysOfWeek: Joi.array().items(Joi.number().integer().min(0).max(6)).max(7),
  }).custom((hours, helpers) => {
    if (hours.restrictRequests === true && (!hours.start || !hours.end || hours.start === hours.end || !hours.daysOfWeek?.length)) {
      return helpers.message({ custom: 'Choose valid working hours and at least one day.' });
    }
    return hours;
  }),
  welfare: Joi.object({
    eShramId: Joi.string().trim().max(64).allow(''),
    pmJayStatus: Joi.string().valid('not_enrolled', 'pending', 'enrolled'),
    stateRolloutNote: Joi.string().trim().max(200).allow(''),
  }),
}).min(1);

export const helperServicesUpdateSchema = Joi.object({
  services: Joi.array().items(Joi.string().valid(...REKHA_SERVICE_TYPES)).unique().required(),
});

export const helperRejectionSchema = Joi.object({
  reason: Joi.string().trim().min(1).max(500).required(),
});

export const helperApprovalSchema = Joi.object({
  approvedServices: Joi.array().items(Joi.string().valid(...REKHA_SERVICE_TYPES)).min(1).optional(),
  trainingCompleted: Joi.boolean().optional(),
});

export const helperHeroSchema = Joi.object({
  isOejaHero: Joi.boolean().required(),
  heroReason: Joi.string().trim().max(300).allow('').default(''),
});

export const helperIdSchema = Joi.string().hex().length(24).required();
