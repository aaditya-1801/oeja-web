import Joi from 'joi';

const safePaise = Joi.number().integer().min(1).max(Number.MAX_SAFE_INTEGER);

const hourlyConfigSchema = Joi.object({
  upToThreeHoursDayPaise: safePaise,
  upToThreeHoursNightPaise: safePaise,
  overThreeHoursDayPaise: safePaise,
  overThreeHoursNightPaise: safePaise,
  nightStartHour: Joi.number().integer().min(0).max(23),
  nightEndHour: Joi.number().integer().min(0).max(23),
  graceMinutesUpToTwoHours: Joi.number().integer().min(0).max(60),
  graceMinutesTwoToSixHours: Joi.number().integer().min(0).max(60),
  graceMinutesOverSixHours: Joi.number().integer().min(0).max(60),
  extraBlockMinutes: Joi.number().integer().min(15).max(60),
  prepayThresholdHours: Joi.number().integer().min(1).max(12),
  prepayHoursOverThreshold: Joi.number().integer().min(1).max(12),
  tripProtectionFeePaise: Joi.number().integer().min(0).max(Number.MAX_SAFE_INTEGER),
  platformFeeBps: Joi.number().integer().min(0).max(10000),
  defaultLockLeadMinutes: Joi.number().integer().min(15).max(1440),
  workerFreeCancelWindowMinutes: Joi.number().integer().min(1).max(30),
  workerLateCancelPenaltyHours: Joi.number().integer().min(1).max(12),
  maxContinuousShiftHours: Joi.number().integer().min(4).max(12),
  mandatoryBreakHours: Joi.number().integer().min(1).max(12),
  handoverOverlapMinutes: Joi.number().integer().min(1).max(30),
  payoutCycleDays: Joi.number().integer().min(7).max(31),
  overtimeMultiplierBps: Joi.number().integer().min(10000).max(30000),
  gigWorkerFundBps: Joi.number().integer().min(0).max(500),
  addonPricesPaise: Joi.object({
    report_pickup: Joi.number().integer().min(0).max(Number.MAX_SAFE_INTEGER),
    park_walk: Joi.number().integer().min(0).max(Number.MAX_SAFE_INTEGER),
    approved_addon: Joi.number().integer().min(0).max(Number.MAX_SAFE_INTEGER),
  }).unknown(false),
}).unknown(false);

export const publishPricingSchema = Joi.object({
  expectedVersion: Joi.number().integer().min(1).max(Number.MAX_SAFE_INTEGER).required(),
  pricesPaise: Joi.object({
    REKHA_HALF: safePaise.required(),
    REKHA_FULL: safePaise.required(),
    REKHA_EXTRA_30: safePaise.required(),
  }).required().unknown(false),
  hourlyConfig: hourlyConfigSchema.optional(),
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
