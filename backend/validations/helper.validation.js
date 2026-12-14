import Joi from 'joi';
import { REKHA_SERVICE_TYPES } from '../constants/rekha.js';

const personName = Joi.string().trim().min(1).max(100).required();

const isAdultDob = (value, helpers) => {
  if (!value) return value;
  const dob = new Date(value);
  if (!Number.isFinite(dob.getTime())) return helpers.message('Please enter a valid date of birth.');
  const now = new Date();
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - dob.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < dob.getUTCDate())) age -= 1;
  if (age < 18) return helpers.message('Rekha Helpers must be at least 18 years old.');
  if (age > 85) return helpers.message('Please enter a valid date of birth.');
  return dob;
};

export const helperRegistrationSchema = Joi.object({
  firstName: personName,
  lastName: personName,
  email: Joi.string().trim().email().lowercase().max(254).required(),
  password: Joi.string().min(8).max(128).required(),
  phone: Joi.string().trim().pattern(/^[0-9]{10}$/).required(),
  gender: Joi.string().valid('Male', 'Female', 'Other', '').optional(),
  dateOfBirth: Joi.alternatives().try(Joi.date().iso(), Joi.string().allow('')).custom(isAdultDob).optional(),
  locality: Joi.string().trim().max(120).optional().allow(''),
  city: Joi.string().trim().max(100).optional().allow(''),
  privateAddress: Joi.string().trim().max(300).optional().allow(''),
  languages: Joi.alternatives().try(Joi.array().items(Joi.string().trim().max(40)), Joi.string().trim().max(200).allow('')).optional(),
  skills: Joi.alternatives().try(Joi.array().items(Joi.string().trim().max(60)), Joi.string().trim().max(300).allow('')).optional(),
  requestedServices: Joi.alternatives().try(
    Joi.array().items(Joi.string().valid(...REKHA_SERVICE_TYPES)),
    Joi.string().trim().max(200).allow(''),
  ).optional(),
});

export const helperProfileUpdateSchema = Joi.object({
  photoUrl: Joi.string().trim().max(500).allow(''),
  gender: Joi.string().valid('Male', 'Female', 'Other', ''),
  dateOfBirth: Joi.alternatives().try(Joi.date().iso(), Joi.valid(null), Joi.string().allow('')).custom((v, h) => (v ? isAdultDob(v, h) : null)),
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
    start: Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/),
    end: Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/),
    daysOfWeek: Joi.array().items(Joi.number().integer().min(0).max(6)).max(7),
  }),
  welfare: Joi.object({
    eShramId: Joi.string().trim().max(64).allow(''),
    pmJayStatus: Joi.string().valid('not_enrolled', 'pending', 'enrolled'),
    stateRolloutNote: Joi.string().trim().max(200).allow(''),
  }),
}).min(1);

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
