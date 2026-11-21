import Joi from 'joi';

export const slotsQuerySchema = Joi.object({
  hospitalId: Joi.string().hex().length(24).required(),
  date: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
  department: Joi.string().trim().min(1).max(100).required(),
  duration: Joi.string().valid('half_day', 'full_day').required(),
}).unknown(false);

export const createRekhaBookingSchema = Joi.object({
  patientId: Joi.string().hex().length(24).required(),
  hospitalId: Joi.string().hex().length(24).required(),
  department: Joi.string().trim().min(1).max(100).required(),
  date: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
  slotStart: Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/).required(),
  offsetMinutes: Joi.number().integer().min(-840).max(840),
  duration: Joi.string().valid('half_day', 'full_day').required(),
  notes: Joi.string().trim().max(1000).allow('').default(''),
}).unknown(false);

export const grantFamilyAccessSchema = Joi.object({
  email: Joi.string().email().max(254).required(),
  canBook: Joi.boolean().required(),
  canTrack: Joi.boolean().required(),
}).custom((value, helpers) => value.canBook || value.canTrack ? value : helpers.error('any.invalid')).unknown(false);

export const validateDate = (date) => {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
};
