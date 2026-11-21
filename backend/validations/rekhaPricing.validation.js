import Joi from 'joi';

const safePaise = Joi.number().integer().min(1).max(Number.MAX_SAFE_INTEGER).required();

export const publishPricingSchema = Joi.object({
  expectedVersion: Joi.number().integer().min(1).max(Number.MAX_SAFE_INTEGER).required(),
  pricesPaise: Joi.object({
    REKHA_HALF: safePaise,
    REKHA_FULL: safePaise,
    REKHA_EXTRA_30: safePaise,
  }).required().unknown(false),
  helperCommission: Joi.alternatives().try(
    Joi.object({
      basis: Joi.string().valid('percentage_basis_points', 'fixed_paise').required(),
      value: Joi.number().integer().min(0).max(Number.MAX_SAFE_INTEGER).required(),
    }).custom((value, helpers) => value.basis === 'percentage_basis_points' && value.value > 10000 ? helpers.error('number.max') : value).unknown(false),
    Joi.valid(null),
  ),
}).unknown(false);

export const pricingHistoryQuerySchema = Joi.object({
  beforeVersion: Joi.number().integer().min(1).max(Number.MAX_SAFE_INTEGER),
  limit: Joi.number().integer().min(1).max(100).default(50),
}).unknown(false);
