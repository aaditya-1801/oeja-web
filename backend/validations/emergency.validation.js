import Joi from 'joi';

const coordinateSchema = Joi.object({
  latitude: Joi.number().min(-90).max(90).required(),
  longitude: Joi.number().min(-180).max(180).required(),
}).required();

export const createEmergencySchema = Joi.object({
  actorType: Joi.string().valid('user', 'guest').optional(),
  guestName: Joi.string().trim().min(2).max(100).optional(),
  guestPhone: Joi.string().trim().min(7).max(25).optional(),
  location: coordinateSchema,
  resolvedAddress: Joi.string().trim().min(3).max(240).required(),
  manualAddress: Joi.string().trim().max(240).allow('').optional(),
  medicalSummary: Joi.string().trim().max(600).allow('').optional(),
  idempotencyKey: Joi.string().trim().min(8).max(120).required(),
});

export const volunteerRespondSchema = Joi.object({
  action: Joi.string().valid('acknowledge', 'accept', 'decline', 'close').required(),
});
