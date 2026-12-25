import mongoose from 'mongoose';
import PricingConfig from '../models/PricingConfig.js';
import PricingConfigState from '../models/PricingConfigState.js';
import PricingAuditEvent from '../models/PricingAuditEvent.js';
import { REKHA_DEFAULT_HOURLY_CONFIG } from '../constants/rekha.js';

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
  scheduledBeforeLockPercent: 100,
  scheduledAfterLockPenaltyPercent: 50,
  fakeQrRefundFirstPercent: 100,
});

const COMPONENT_BY_DURATION = Object.freeze({ half_day: 'REKHA_HALF', full_day: 'REKHA_FULL' });

export const getEffectiveHourlyConfig = (config = null) => ({
  ...REKHA_DEFAULT_HOURLY_CONFIG,
  ...(config?.hourlyConfig || {}),
  addonPricesPaise: {
    ...REKHA_DEFAULT_HOURLY_CONFIG.addonPricesPaise,
    ...(config?.hourlyConfig?.addonPricesPaise || {}),
  },
});

export const isNightLocalHour = (hour, nightStartHour = 20, nightEndHour = 6) => {
  if (nightStartHour === nightEndHour) return false;
  if (nightStartHour > nightEndHour) {
    return hour >= nightStartHour || hour < nightEndHour;
  }
  return hour >= nightStartHour && hour < nightEndHour;
};

export const splitDayNightMinutes = ({
  startAt,
  durationMinutes,
  offsetMinutes = 330,
  nightStartHour = 20,
  nightEndHour = 6,
}) => {
  const startMs = startAt instanceof Date ? startAt.getTime() : Date.parse(startAt);
  const totalMinutes = Math.max(0, Math.round(durationMinutes));
  if (!Number.isFinite(startMs) || totalMinutes === 0) {
    return { dayMinutes: totalMinutes, nightMinutes: 0 };
  }
  let dayMinutes = 0;
  let nightMinutes = 0;
  for (let i = 0; i < totalMinutes; i += 1) {
    const localMs = startMs + (i + offsetMinutes) * 60_000;
    const localHour = new Date(localMs).getUTCHours();
    if (isNightLocalHour(localHour, nightStartHour, nightEndHour)) nightMinutes += 1;
    else dayMinutes += 1;
  }
  return { dayMinutes, nightMinutes };
};

export const getGraceMinutesForHours = (bookedHours, hc = REKHA_DEFAULT_HOURLY_CONFIG) => {
  if (bookedHours <= 2) return hc.graceMinutesUpToTwoHours;
  if (bookedHours <= 6) return hc.graceMinutesTwoToSixHours;
  return hc.graceMinutesOverSixHours;
};

const computeSplitAmountPaise = ({ dayMinutes, nightMinutes, dayRatePaise, nightRatePaise }) => (
  Math.round((dayMinutes * dayRatePaise) / 60) + Math.round((nightMinutes * nightRatePaise) / 60)
);

export const calculateHourlyQuote = ({
  startAt,
  expectedHours,
  offsetMinutes = 330,
  serviceType = 'hospital_visit',
  addons = [],
  config = null,
}) => {
  const hc = getEffectiveHourlyConfig(config);
  const hours = Number(expectedHours);
  if (!Number.isFinite(hours) || hours < 1 || hours > 24) {
    throw Object.assign(new Error('Expected hours must be between 1 and 24.'), { code: 'REKHA_INVALID_HOURS' });
  }
  const overThree = hours > hc.prepayThresholdHours;
  const dayRatePaise = overThree ? hc.overThreeHoursDayPaise : hc.upToThreeHoursDayPaise;
  const nightRatePaise = overThree ? hc.overThreeHoursNightPaise : hc.upToThreeHoursNightPaise;

  const fullMinutes = Math.round(hours * 60);
  const fullSplit = splitDayNightMinutes({
    startAt,
    durationMinutes: fullMinutes,
    offsetMinutes,
    nightStartHour: hc.nightStartHour,
    nightEndHour: hc.nightEndHour,
  });

  const upfrontHours = overThree ? hc.prepayHoursOverThreshold : hours;
  const upfrontMinutes = Math.round(upfrontHours * 60);
  const upfrontSplit = splitDayNightMinutes({
    startAt,
    durationMinutes: upfrontMinutes,
    offsetMinutes,
    nightStartHour: hc.nightStartHour,
    nightEndHour: hc.nightEndHour,
  });

  const estimatedServiceFeePaise = computeSplitAmountPaise({
    ...fullSplit,
    dayRatePaise,
    nightRatePaise,
  });
  const upfrontServiceFeePaise = computeSplitAmountPaise({
    ...upfrontSplit,
    dayRatePaise,
    nightRatePaise,
  });

  const resolvedAddons = (Array.isArray(addons) ? addons : []).map((code) => {
    const amountPaise = hc.addonPricesPaise?.[code] ?? 0;
    return { code, label: code.replaceAll('_', ' '), amountPaise };
  });
  if (serviceType === 'report_pickup' && !resolvedAddons.some((item) => item.code === 'report_pickup')) {
    const fee = hc.addonPricesPaise?.report_pickup ?? 0;
    if (fee > 0) resolvedAddons.push({ code: 'report_pickup', label: 'Report Collection & Drop', amountPaise: fee });
  }
  const addonsPaise = resolvedAddons.reduce((sum, item) => sum + item.amountPaise, 0);
  const tripProtectionFeePaise = hc.tripProtectionFeePaise;

  const upfrontTotalPaise = upfrontServiceFeePaise + addonsPaise + tripProtectionFeePaise;
  const estimatedFullTotalPaise = estimatedServiceFeePaise + addonsPaise + tripProtectionFeePaise;

  return {
    currency: 'INR',
    expectedHours: hours,
    tier: overThree ? 'over_3_hours' : 'up_to_3_hours',
    dayRatePaise,
    nightRatePaise,
    graceMinutes: getGraceMinutesForHours(hours, hc),
    extraBlockMinutes: hc.extraBlockMinutes,
    nightStartHour: hc.nightStartHour,
    nightEndHour: hc.nightEndHour,
    fullSplit,
    upfrontHours,
    upfrontSplit,
    upfrontServiceFeePaise,
    estimatedServiceFeePaise,
    addons: resolvedAddons,
    addonsPaise,
    tripProtectionFeePaise,
    upfrontTotalPaise,
    estimatedFullTotalPaise,
    platformFeeBps: hc.platformFeeBps,
  };
};

export const calculateFinalTripBill = ({
  bookedHours,
  startedAt,
  endedAt,
  offsetMinutes = 330,
  addons = [],
  upfrontPaidPaise = 0,
  includeTripProtectionFee = true,
  packageFeePaise = null,
  config = null,
}) => {
  const hc = getEffectiveHourlyConfig(config);
  const hours = Number(bookedHours);
  const startMs = startedAt instanceof Date ? startedAt.getTime() : Date.parse(startedAt);
  const endMs = endedAt instanceof Date ? endedAt.getTime() : Date.parse(endedAt);
  if (!Number.isFinite(hours) || hours <= 0 || !Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
    throw Object.assign(new Error('Invalid trip timestamps or booked hours for billing.'), { code: 'REKHA_BILLING_INVALID' });
  }

  const bookedMinutes = Math.round(hours * 60);
  const actualMinutes = Math.max(1, Math.ceil((endMs - startMs) / 60_000));
  const fixedPackage = Number.isSafeInteger(packageFeePaise) && packageFeePaise > 0;
  const graceMinutesApplied = fixedPackage ? 0 : getGraceMinutesForHours(hours, hc);
  const blockSize = hc.extraBlockMinutes || 30;

  let extraHalfHourBlocks = 0;
  let billableMinutes = bookedMinutes;
  if (!fixedPackage && actualMinutes > bookedMinutes + graceMinutesApplied) {
    const excessMinutes = actualMinutes - (bookedMinutes + graceMinutesApplied);
    extraHalfHourBlocks = Math.ceil(excessMinutes / blockSize);
    billableMinutes = bookedMinutes + (extraHalfHourBlocks * blockSize);
  }

  const effectiveHoursForTier = Math.max(hours, billableMinutes / 60);
  const overThree = effectiveHoursForTier > hc.prepayThresholdHours;
  const dayRatePaise = overThree ? hc.overThreeHoursDayPaise : hc.upToThreeHoursDayPaise;
  const nightRatePaise = overThree ? hc.overThreeHoursNightPaise : hc.upToThreeHoursNightPaise;

  const { dayMinutes, nightMinutes } = splitDayNightMinutes({
    startAt: new Date(startMs),
    durationMinutes: billableMinutes,
    offsetMinutes,
    nightStartHour: hc.nightStartHour,
    nightEndHour: hc.nightEndHour,
  });

  const serviceFeePaise = fixedPackage ? packageFeePaise : computeSplitAmountPaise({
    dayMinutes,
    nightMinutes,
    dayRatePaise,
    nightRatePaise,
  });

  const addonsPaise = (Array.isArray(addons) ? addons : []).reduce((sum, item) => sum + (item.amountPaise || 0), 0);
  const tripProtectionFeePaise = includeTripProtectionFee ? hc.tripProtectionFeePaise : 0;
  const totalAmountPaise = serviceFeePaise + addonsPaise + tripProtectionFeePaise;

  const paid = Math.max(0, Math.round(upfrontPaidPaise));
  const balanceDuePaise = Math.max(0, totalAmountPaise - paid);
  const refundDuePaise = Math.max(0, paid - totalAmountPaise);

  // Trip Protection Fee is NEVER taken from the worker's pay.
  const workerGrossPaise = serviceFeePaise + addonsPaise;
  const platformFeePaise = Math.round((workerGrossPaise * hc.platformFeeBps) / 10_000);
  const workerNetPaise = Math.max(0, workerGrossPaise - platformFeePaise);

  return {
    bookedHours: hours,
    actualMinutes,
    graceMinutesApplied,
    extraHalfHourBlocks,
    billableMinutes,
    dayMinutes,
    nightMinutes,
    dayRatePaise,
    nightRatePaise,
    serviceFeePaise,
    addonsPaise,
    tripProtectionFeePaise,
    totalAmountPaise,
    upfrontPaidPaise: paid,
    balanceDuePaise,
    refundDuePaise,
    balancePaymentStatus: balanceDuePaise > 0 ? 'pending' : 'not_required',
    platformFeePaise,
    workerGrossPaise,
    workerNetPaise,
  };
};

// Earnings use the immutable bill calculated when the visit is completed.
// Legacy visits without a final bill use their saved price snapshot and fee.
export const getWorkerVisitEarnings = (booking, config = null) => {
  const paise = (value) => Number.isSafeInteger(value) && value >= 0 ? value : undefined;
  const bill = booking.finalBill;
  const hc = getEffectiveHourlyConfig(config);
  if (bill?.computedAt || (paise(bill?.workerGrossPaise) ?? 0) > 0 || (paise(bill?.workerNetPaise) ?? 0) > 0) {
    const gross = paise(bill.workerGrossPaise) ?? ((paise(bill.serviceFeePaise) ?? 0) + (paise(bill.addonsPaise) ?? 0));
    const fee = paise(bill.platformFeePaise) ?? Math.round(gross * hc.platformFeeBps / 10_000);
    return { workerGrossPaise: gross, platformFeePaise: fee, workerNetPaise: paise(bill.workerNetPaise) ?? Math.max(0, gross - fee) };
  }

  const snapshot = booking.priceSnapshot;
  const protection = paise(snapshot?.tripProtectionFeePaise)
    ?? (snapshot?.components || []).filter(item => item.code === 'REKHA_TRIP_PROTECTION')
      .reduce((sum, item) => sum + (paise(item.amountPaise) ?? 0), 0);
  const gross = Math.max(0, (paise(snapshot?.totalAmountPaise) ?? 0) - protection);
  const fee = Math.round(gross * hc.platformFeeBps / 10_000);
  return { workerGrossPaise: gross, platformFeePaise: fee, workerNetPaise: Math.max(0, gross - fee) };
};

export const getCurrentPricingConfig = async ({ ConfigModel = PricingConfig, StateModel = PricingConfigState } = {}) => {
  const state = await StateModel.findById('rekha-pricing').lean();
  if (!state) return null;
  return ConfigModel.findOne({ version: state.currentVersion }).lean();
};

// Billing uses the pricing version recorded when the booking was quoted.
export const getBookingPricingConfig = (snapshot) => Number.isSafeInteger(snapshot?.pricingConfigVersion)
  ? PricingConfig.findOne({ version: snapshot.pricingConfigVersion }).lean()
  : getCurrentPricingConfig();

export const toPublicPricing = (config) => ({
  version: config.version,
  currency: 'INR',
  components: {
    REKHA_HALF: { amountPaise: config.pricesPaise.REKHA_HALF, availableForBooking: true },
    REKHA_FULL: { amountPaise: config.pricesPaise.REKHA_FULL, availableForBooking: true },
    REKHA_EXTRA_30: { amountPaise: config.pricesPaise.REKHA_EXTRA_30, availableForBooking: false },
  },
  hourly: getEffectiveHourlyConfig(config),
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
    pricingModel: 'package',
    components: [{ code, label: durationCode === 'half_day' ? 'Half-day hospital visit' : 'Full-day hospital visit', amountPaise }],
    totalAmountPaise: amountPaise,
    currency: 'INR',
    refundPolicyVersion: config.refundPolicy.version,
  };
};

export const createHourlyBookingPriceSnapshot = async ({
  startAt,
  expectedHours,
  offsetMinutes = 330,
  serviceType = 'hospital_visit',
  addons = [],
  getCurrent = getCurrentPricingConfig,
}) => {
  const config = await getCurrent();
  const effectiveConfig = config || {
    version: 1,
    hourlyConfig: REKHA_DEFAULT_HOURLY_CONFIG,
    refundPolicy: REKHA_REFUND_POLICY_V1,
  };
  const quote = calculateHourlyQuote({
    startAt,
    expectedHours,
    offsetMinutes,
    serviceType,
    addons,
    config: effectiveConfig,
  });
  const components = [
    {
      code: 'REKHA_HOURLY_UPFRONT',
      label: `Rekha care (${quote.upfrontHours} h charged upfront)`,
      amountPaise: quote.upfrontServiceFeePaise,
    },
  ];
  components.push(...quote.addons.filter(item => item.amountPaise > 0).map(item => ({
    code: 'REKHA_ADDON', label: item.label, amountPaise: item.amountPaise,
  })));
  if (quote.tripProtectionFeePaise > 0) {
    components.push({
      code: 'REKHA_TRIP_PROTECTION',
      label: 'Trip Protection Fee (Accident + Liability Cover)',
      amountPaise: quote.tripProtectionFeePaise,
    });
  }
  return {
    snapshot: {
      pricingConfigVersion: effectiveConfig.version,
      pricingModel: 'hourly_v2',
      components,
      totalAmountPaise: quote.upfrontTotalPaise,
      estimatedFullTotalPaise: quote.estimatedFullTotalPaise,
      upfrontHoursCharged: quote.upfrontHours,
      tripProtectionFeePaise: quote.tripProtectionFeePaise,
      currency: 'INR',
      refundPolicyVersion: effectiveConfig.refundPolicy?.version || 1,
    },
    quote,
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
    hourlyConfig: { ...REKHA_DEFAULT_HOURLY_CONFIG },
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
  hourlyConfig,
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
      const nextPrices = pricesPaise || previous.pricesPaise;
      const changedComponents = Object.keys(nextPrices).filter((key) => nextPrices[key] !== previous.pricesPaise[key]);
      const prevHourly = getEffectiveHourlyConfig(previous);
      const nextHourly = hourlyConfig ? { ...prevHourly, ...hourlyConfig, addonPricesPaise: { ...prevHourly.addonPricesPaise, ...(hourlyConfig.addonPricesPaise || {}) } } : prevHourly;
      if (hourlyConfig && JSON.stringify(nextHourly) !== JSON.stringify(prevHourly)) changedComponents.push('HOURLY_CONFIG');
      const nextCommission = helperCommission === undefined ? (previous.helperCommission || null) : helperCommission;
      if (JSON.stringify(nextCommission) !== JSON.stringify(previous.helperCommission || null)) changedComponents.push('HELPER_COMMISSION');
      if (!changedComponents.length) throw Object.assign(new Error('At least one pricing component must change.'), { code: 'PRICING_NO_CHANGE' });
      const version = state.currentVersion + 1;
      const next = {
        version,
        pricesPaise: nextPrices,
        hourlyConfig: nextHourly,
        currency: 'INR',
        refundPolicy: previous.refundPolicy,
        helperCommission: nextCommission,
        createdBy: adminActorId,
        requestId,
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
