import Joi from 'joi';
import { SHARED_CAPACITY_DEPARTMENT_KEY } from '../constants/rekha.js';

const interval = Joi.object({ start: Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/).required(), end: Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/).required() });
const hospitalShape = {
  name: Joi.string().trim().min(2).max(160),
  address: Joi.object({ line1: Joi.string().trim().max(200), line2: Joi.string().allow('').max(200), city: Joi.string().trim().max(100), state: Joi.string().trim().max(100), pinCode: Joi.string().trim().max(12), country: Joi.string().trim().max(100) }),
  location: Joi.object({ latitude: Joi.number().min(-90).max(90), longitude: Joi.number().min(-180).max(180) }).and('latitude', 'longitude'),
  timeZone: Joi.string().trim().max(64),
  departments: Joi.array().items(Joi.object({ name: Joi.string().trim().min(1).max(100).custom((value, helpers) => value.toLowerCase() === SHARED_CAPACITY_DEPARTMENT_KEY ? helpers.error('any.invalid') : value).required(), enabled: Joi.boolean().default(true) })).max(100),
  opdHours: Joi.array().items(Joi.object({ dayOfWeek: Joi.number().integer().min(0).max(6).required(), intervals: Joi.array().items(interval).max(8).required() })).max(7),
  gates: Joi.array().items(Joi.string().trim().max(100)).max(100),
  rekhaEnabled: Joi.boolean(), hfrId: Joi.string().trim().allow('').max(100),
  partner: Joi.string().hex().length(24).allow(null),
  bookingConfig: Joi.object({
    slotIntervalMinutes: Joi.number().integer().min(1).max(1440),
    defaultSlotCapacity: Joi.number().integer().min(1).max(10000),
    departmentCapacities: Joi.array().items(Joi.object({ departmentName: Joi.string().trim().custom((value, helpers) => value.toLowerCase() === SHARED_CAPACITY_DEPARTMENT_KEY ? helpers.error('any.invalid') : value).required(), capacity: Joi.number().integer().min(1).max(10000).required() })).max(100),
    visitDurations: Joi.array().items(Joi.object({ code: Joi.string().valid('half_day', 'full_day').required(), label: Joi.string().trim().min(1).max(80).required(), minutes: Joi.number().integer().min(1).max(1440).required() })).min(1).max(2),
  }),
};

export const createHospitalSchema = Joi.object({
  ...hospitalShape,
  address: Joi.object({ line1: Joi.string().trim().min(1).max(200).required(), line2: Joi.string().allow('').max(200), city: Joi.string().trim().min(1).max(100).required(), state: Joi.string().trim().min(1).max(100).required(), pinCode: Joi.string().trim().min(1).max(12).required(), country: Joi.string().trim().max(100) }).required(),
  location: Joi.object({ latitude: Joi.number().min(-90).max(90).required(), longitude: Joi.number().min(-180).max(180).required() }).required(),
  bookingConfig: Joi.object({ slotIntervalMinutes: Joi.number().integer().min(1).max(1440).required(), defaultSlotCapacity: Joi.number().integer().min(1).max(10000).required(), departmentCapacities: hospitalShape.bookingConfig.extract('departmentCapacities').default([]), visitDurations: hospitalShape.bookingConfig.extract('visitDurations').required() }).required(),
}).fork(['name', 'timeZone', 'departments', 'opdHours', 'gates', 'rekhaEnabled'], (schema) => schema.required()).unknown(false);
export const updateHospitalSchema = Joi.object(hospitalShape).min(1).unknown(false);

export const validateHospitalPayload = (payload, mode = 'create') => (mode === 'create' ? createHospitalSchema : updateHospitalSchema).validate(payload, { abortEarly: false, convert: true });
