import crypto from 'node:crypto';
import logger from '../utils/logger.js';

/**
 * Oeja Rekha Automated Trip Insurance Service (Blueprint Slide 8).
 * Live trip timer === Insurance timer:
 *   COVER ON  -> Worker taps 'Met patient'
 *   COVER OFF -> Worker taps 'Service ended'
 * Covers:
 *   1. Worker Accident Cover (death, permanent disability, accident hospitalisation)
 *   2. Patient Liability Cover (patient falls/hurt in care, damage during trip)
 * Runs via pluggable IRDAI-licensed broker/insurtech webhook or deterministic sandbox cover.
 */
export const activateTripCover = async ({ booking, helperId, now = new Date() }) => {
  const providerName = process.env.REKHA_INSURER_PROVIDER || 'IRDAI-Group-Insurtech-Sandbox';
  const shortCode = crypto.createHash('sha256').update(`${booking._id}:${helperId}:${now.toISOString()}`).digest('hex').slice(0, 10).toUpperCase();
  const policyReference = `OEJA-REKHA-COV-${shortCode}`;

  logger.info('Rekha trip insurance COVER ON', {
    bookingId: String(booking._id),
    helperId: String(helperId || ''),
    policyReference,
    providerName,
    covers: ['worker_accident', 'patient_liability'],
  });

  return {
    coverStatus: 'active',
    policyReference,
    providerName,
    coverOnAt: now,
    coverOffAt: null,
    tripProtectionFeePaise: booking.insurance?.tripProtectionFeePaise
      ?? booking.priceSnapshot?.tripProtectionFeePaise
      ?? 1500,
  };
};

export const deactivateTripCover = async ({ booking, now = new Date() }) => {
  const policyReference = booking.insurance?.policyReference || `OEJA-REKHA-COV-${String(booking._id).slice(-8).toUpperCase()}`;
  const providerName = booking.insurance?.providerName || process.env.REKHA_INSURER_PROVIDER || 'IRDAI-Group-Insurtech-Sandbox';

  logger.info('Rekha trip insurance COVER OFF', {
    bookingId: String(booking._id),
    policyReference,
    providerName,
    coverOnAt: booking.insurance?.coverOnAt,
    coverOffAt: now,
  });

  return {
    coverStatus: booking.insurance?.coverStatus === 'claim_open' ? 'claim_open' : 'closed',
    policyReference,
    providerName,
    coverOnAt: booking.insurance?.coverOnAt || booking.tripTimer?.startedAt || now,
    coverOffAt: now,
    tripProtectionFeePaise: booking.insurance?.tripProtectionFeePaise ?? 0,
  };
};
