import Joi from 'joi';

export const createLabBookingSchema = Joi.object({
  requestKey: Joi.string().pattern(/^[\w-]{12,80}$/).required(),
  reference: Joi.string().trim().min(1).max(120).required(),
  testName: Joi.string().trim().min(1).max(60).required(),
  collectionMode: Joi.string().valid('walk-in', 'home').required(),
  collectionAddress: Joi.when('collectionMode', {
    is: 'home', then: Joi.string().trim().min(1).max(300).required(), otherwise: Joi.forbidden(),
  }),
  scheduledAt: Joi.date().iso().required(),
}).required();

export const updateLabBookingSchema = Joi.object({
  status: Joi.string().valid('accepted', 'progress', 'declined').required(),
}).required();
