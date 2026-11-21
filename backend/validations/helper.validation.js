import Joi from 'joi';

const personName = Joi.string().trim().min(1).max(100).required();

export const helperRegistrationSchema = Joi.object({
  firstName: personName,
  lastName: personName,
  email: Joi.string().trim().email().lowercase().max(254).required(),
  password: Joi.string().min(8).max(128).required(),
  phone: Joi.string().trim().pattern(/^[0-9]{10}$/).required(),
});

export const helperRejectionSchema = Joi.object({
  reason: Joi.string().trim().min(1).max(500).required(),
});

export const helperIdSchema = Joi.string().hex().length(24).required();
