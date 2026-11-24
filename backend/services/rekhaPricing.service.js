import mongoose from 'mongoose';
import PricingConfig from '../models/PricingConfig.js';
import PricingConfigState from '../models/PricingConfigState.js';
import PricingAuditEvent from '../models/PricingAuditEvent.js';

export const INITIAL_REKHA_PRICES_PAISE = Object.freeze({
  REKHA_HALF: 14900,
  REKHA_FULL: 24900,
  REKHA_EXTRA_30: 4000,
});

export const REKHA_REFUND_POLICY_V1 = Object.freeze({
  version: 1,
  cancellationAtLeastSixHoursPercent: 100,
  cancellationInsideSixHoursPercent: 50,
  helperNoShowPercent: 100,
  paidUnfulfilledPercent: 100,
});

const COMPONENT_BY_DURATION = Object.freeze({ half_day: 'REKHA_HALF', full_day: 'REKHA_FULL' });

export const getCurrentPricingConfig = async ({ ConfigModel = PricingConfig, StateModel = PricingConfigState } = {}) => {
  const state = await StateModel.findById('rekha-pricing').lean();
  if (!state) return null;
  return ConfigModel.findOne({ version: state.currentVersion }).lean();
};

export const toPublicPricing = (config) => ({
  version: config.version,
  currency: 'INR',
  components: {
    REKHA_HALF: { amountPaise: config.pricesPaise.REKHA_HALF, availableForBooking: true },
    REKHA_FULL: { amountPaise: config.pricesPaise.REKHA_FULL, availableForBooking: true },
    REKHA_EXTRA_30: { amountPaise: config.pricesPaise.REKHA_EXTRA_30, availableForBooking: false },
  },
  refundPolicyVersion: config.refundPolicy.version,
});

export const toAdminPricing = (config) => ({ ...toPublicPricing(config), helperCommission: config.helperCommission || null });

export const createBookingPriceSnapshot = async (durationCode, { getCurrent = getCurrentPricingConfig } = {}) => {
  const code = COMPONENT_BY_DURATION[durationCode];
  if (!code) throw Object.assign(new Error('Unsupported Rekha duration.'), { code: 'REKHA_PRICE_UNAVAILABLE' });
  const config = await getCurrent();
  if (!config) throw Object.assign(new Error('Rekha pricing is not initialized.'), { code: 'REKHA_PRICE_UNAVAILABLE' });
  const amountPaise = config.pricesPaise?.[code];
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) throw Object.assign(new Error('Rekha pricing must be a positive integer number of paise.'), { code: 'REKHA_PRICE_UNAVAILABLE' });
  return {
    pricingConfigVersion: config.version,
    components: [{ code, amountPaise }],
    totalAmountPaise: amountPaise,
    currency: 'INR',
    refundPolicyVersion: config.refundPolicy.version,
  };
};

export const isBookingPaymentEligible = (booking, now = new Date()) => Boolean(
  booking?.priceSnapshot
  && Number.isSafeInteger(booking.priceSnapshot.totalAmountPaise)
  && booking.status === 'pending_payment'
  && booking.capacityReservationState === 'held'
  && booking.expiresAt instanceof Date
  && booking.expiresAt > now,
);

export const initializePricingDefaults = async ({
  session = null,
  ConfigModel = PricingConfig,
  StateModel = PricingConfigState,
  AuditModel = PricingAuditEvent,
  requestId = 'system-pricing-seed',
} = {}) => {
  const currentState = await StateModel.findById('rekha-pricing').session(session).lean();
  if (currentState) {
    const existing = await ConfigModel.findOne({ version: currentState.currentVersion }).session(session).lean();
    if (!existing) throw new Error('Pricing configuration head references a missing version.');
    return existing;
  }
  const now = new Date();
  const config = {
    version: 1,
    pricesPaise: INITIAL_REKHA_PRICES_PAISE,
    currency: 'INR',
    refundPolicy: REKHA_REFUND_POLICY_V1,
    createdBy: null,
    requestId,
  };
  await ConfigModel.create([config], { session });
  await StateModel.create([{ _id: 'rekha-pricing', currentVersion: 1 }], { session });
  await AuditModel.create([{
    actorType: 'SYSTEM', action: 'PRICING_INITIALIZED', pricingConfigVersion: 1,
    requestId, changedComponents: Object.keys(INITIAL_REKHA_PRICES_PAISE), occurredAt: now,
  }], { session });
  return { ...config, createdAt: now, updatedAt: now };
};

export const publishPricingVersion = async ({
  expectedVersion,
  pricesPaise,
  helperCommission,
  adminActorId,
  requestId,
  sessionFactory = () => mongoose.startSession(),
  ConfigModel = PricingConfig,
  StateModel = PricingConfigState,
  AuditModel = PricingAuditEvent,
}) => {
  const session = await sessionFactory();
  let published;
  try {
    await session.withTransaction(async () => {
      const state = await StateModel.findById('rekha-pricing').session(session).lean();
      if (!state || state.currentVersion !== expectedVersion) {
        throw Object.assign(new Error('Pricing changed since it was read. Refresh and retry.'), { code: 'PRICING_VERSION_CONFLICT' });
      }
      const previous = await ConfigModel.findOne({ version: state.currentVersion }).session(session).lean();
      if (!previous) throw new Error('Current pricing configuration is missing.');
      const changedComponents = Object.keys(pricesPaise).filter((key) => pricesPaise[key] !== previous.pricesPaise[key]);
      const nextCommission = helperCommission === undefined ? (previous.helperCommission || null) : helperCommission;
      if (JSON.stringify(nextCommission) !== JSON.stringify(previous.helperCommission || null)) changedComponents.push('HELPER_COMMISSION');
      if (!changedComponents.length) throw Object.assign(new Error('At least one pricing component must change.'), { code: 'PRICING_NO_CHANGE' });
      const version = state.currentVersion + 1;
      const next = {
        version, pricesPaise, currency: 'INR', refundPolicy: previous.refundPolicy, helperCommission: nextCommission,
        createdBy: adminActorId, requestId,
      };
      const [created] = await ConfigModel.create([next], { session });
      await AuditModel.create([{
        actorType: 'ADMIN', adminActorId, action: 'PRICING_PUBLISHED', pricingConfigVersion: version,
        requestId, changedComponents, occurredAt: new Date(),
      }], { session });
      const result = await StateModel.updateOne(
        { _id: 'rekha-pricing', currentVersion: expectedVersion },
        { $set: { currentVersion: version } }, { session },
      );
      if (result.modifiedCount !== 1) throw Object.assign(new Error('Pricing changed concurrently. Refresh and retry.'), { code: 'PRICING_VERSION_CONFLICT' });
      published = created.toObject();
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
    return published;
  } catch (error) {
    if (error.code === 11000) throw Object.assign(new Error('Pricing changed concurrently. Refresh and retry.'), { code: 'PRICING_VERSION_CONFLICT' });
    throw error;
  } finally {
    await session.endSession();
  }
};
