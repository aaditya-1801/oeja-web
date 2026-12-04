import mongoose from 'mongoose';
import { REKHA_DEFAULT_HOURLY_CONFIG } from '../constants/rekha.js';

const commissionSchema = new mongoose.Schema({
  basis: { type: String, enum: ['percentage_basis_points', 'fixed_paise'], required: true, immutable: true },
  value: { type: Number, min: 0, max: Number.MAX_SAFE_INTEGER, validate: Number.isSafeInteger, required: true, immutable: true },
}, { _id: false, strict: 'throw' });

const hourlyConfigSchema = new mongoose.Schema({
  upToThreeHoursDayPaise: { type: Number, min: 1, validate: Number.isSafeInteger, default: REKHA_DEFAULT_HOURLY_CONFIG.upToThreeHoursDayPaise, immutable: true },
  upToThreeHoursNightPaise: { type: Number, min: 1, validate: Number.isSafeInteger, default: REKHA_DEFAULT_HOURLY_CONFIG.upToThreeHoursNightPaise, immutable: true },
  overThreeHoursDayPaise: { type: Number, min: 1, validate: Number.isSafeInteger, default: REKHA_DEFAULT_HOURLY_CONFIG.overThreeHoursDayPaise, immutable: true },
  overThreeHoursNightPaise: { type: Number, min: 1, validate: Number.isSafeInteger, default: REKHA_DEFAULT_HOURLY_CONFIG.overThreeHoursNightPaise, immutable: true },
  nightStartHour: { type: Number, min: 0, max: 23, default: REKHA_DEFAULT_HOURLY_CONFIG.nightStartHour, immutable: true },
  nightEndHour: { type: Number, min: 0, max: 23, default: REKHA_DEFAULT_HOURLY_CONFIG.nightEndHour, immutable: true },
  graceMinutesUpToTwoHours: { type: Number, min: 0, max: 60, default: REKHA_DEFAULT_HOURLY_CONFIG.graceMinutesUpToTwoHours, immutable: true },
  graceMinutesTwoToSixHours: { type: Number, min: 0, max: 60, default: REKHA_DEFAULT_HOURLY_CONFIG.graceMinutesTwoToSixHours, immutable: true },
  graceMinutesOverSixHours: { type: Number, min: 0, max: 60, default: REKHA_DEFAULT_HOURLY_CONFIG.graceMinutesOverSixHours, immutable: true },
  extraBlockMinutes: { type: Number, min: 15, max: 60, default: REKHA_DEFAULT_HOURLY_CONFIG.extraBlockMinutes, immutable: true },
  prepayThresholdHours: { type: Number, min: 1, max: 12, default: REKHA_DEFAULT_HOURLY_CONFIG.prepayThresholdHours, immutable: true },
  prepayHoursOverThreshold: { type: Number, min: 1, max: 12, default: REKHA_DEFAULT_HOURLY_CONFIG.prepayHoursOverThreshold, immutable: true },
  tripProtectionFeePaise: { type: Number, min: 0, validate: Number.isSafeInteger, default: REKHA_DEFAULT_HOURLY_CONFIG.tripProtectionFeePaise, immutable: true },
  platformFeeBps: { type: Number, min: 0, max: 10000, default: REKHA_DEFAULT_HOURLY_CONFIG.platformFeeBps, immutable: true },
  defaultLockLeadMinutes: { type: Number, min: 15, max: 1440, default: REKHA_DEFAULT_HOURLY_CONFIG.defaultLockLeadMinutes, immutable: true },
  workerFreeCancelWindowMinutes: { type: Number, min: 1, max: 30, default: REKHA_DEFAULT_HOURLY_CONFIG.workerFreeCancelWindowMinutes, immutable: true },
  workerLateCancelPenaltyHours: { type: Number, min: 1, max: 12, default: REKHA_DEFAULT_HOURLY_CONFIG.workerLateCancelPenaltyHours, immutable: true },
  maxContinuousShiftHours: { type: Number, min: 4, max: 12, default: REKHA_DEFAULT_HOURLY_CONFIG.maxContinuousShiftHours, immutable: true },
  mandatoryBreakHours: { type: Number, min: 1, max: 12, default: REKHA_DEFAULT_HOURLY_CONFIG.mandatoryBreakHours, immutable: true },
  handoverOverlapMinutes: { type: Number, min: 1, max: 30, default: REKHA_DEFAULT_HOURLY_CONFIG.handoverOverlapMinutes, immutable: true },
  payoutCycleDays: { type: Number, min: 7, max: 31, default: REKHA_DEFAULT_HOURLY_CONFIG.payoutCycleDays, immutable: true },
  overtimeMultiplierBps: { type: Number, min: 10000, max: 30000, default: REKHA_DEFAULT_HOURLY_CONFIG.overtimeMultiplierBps, immutable: true },
  gigWorkerFundBps: { type: Number, min: 0, max: 500, default: REKHA_DEFAULT_HOURLY_CONFIG.gigWorkerFundBps, immutable: true },
  addonPricesPaise: {
    report_pickup: { type: Number, min: 0, validate: Number.isSafeInteger, default: REKHA_DEFAULT_HOURLY_CONFIG.addonPricesPaise.report_pickup, immutable: true },
    park_walk: { type: Number, min: 0, validate: Number.isSafeInteger, default: REKHA_DEFAULT_HOURLY_CONFIG.addonPricesPaise.park_walk, immutable: true },
    approved_addon: { type: Number, min: 0, validate: Number.isSafeInteger, default: REKHA_DEFAULT_HOURLY_CONFIG.addonPricesPaise.approved_addon, immutable: true },
  },
}, { _id: false });

const schema = new mongoose.Schema({
  version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
  pricesPaise: {
    REKHA_HALF: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
    REKHA_FULL: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
    REKHA_EXTRA_30: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
  },
  hourlyConfig: { type: hourlyConfigSchema, default: () => ({ ...REKHA_DEFAULT_HOURLY_CONFIG }), immutable: true },
  currency: { type: String, enum: ['INR'], required: true, default: 'INR', immutable: true },
  refundPolicy: {
    version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
    cancellationAtLeastSixHoursPercent: { type: Number, enum: [100], required: true, immutable: true },
    cancellationInsideSixHoursPercent: { type: Number, enum: [50], required: true, immutable: true },
    helperNoShowPercent: { type: Number, enum: [100], required: true, immutable: true },
    paidUnfulfilledPercent: { type: Number, enum: [100], required: true, immutable: true },
    scheduledBeforeLockPercent: { type: Number, default: 100, immutable: true },
    scheduledAfterLockPenaltyPercent: { type: Number, default: 50, immutable: true },
    fakeQrRefundFirstPercent: { type: Number, default: 100, immutable: true },
  },
  helperCommission: { type: commissionSchema, default: null, immutable: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, immutable: true },
  requestId: { type: String, required: true, maxlength: 128, immutable: true },
}, { timestamps: true, versionKey: false, strict: 'throw', autoIndex: false });

schema.path('helperCommission').validate({
  validator: (value) => !value || value.basis !== 'percentage_basis_points' || value.value <= 10000,
  message: 'Percentage commission must not exceed 10000 basis points.',
});

schema.index({ version: 1 }, { unique: true, name: 'uq_pricing_config_version' });
schema.pre('save', function insertOnly() { if (!this.isNew) throw new Error('Pricing configurations are immutable; publish a new version.'); });
for (const operation of ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace', 'deleteOne', 'deleteMany', 'findOneAndDelete']) {
  schema.pre(operation, function insertOnly() { throw new Error('Pricing configurations are immutable; publish a new version.'); });
}
schema.pre('bulkWrite', function insertOnly() { throw new Error('Pricing configurations are immutable; publish a new version.'); });

export default mongoose.models.PricingConfig || mongoose.model('PricingConfig', schema);
