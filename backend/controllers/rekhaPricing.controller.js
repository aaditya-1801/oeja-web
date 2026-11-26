import PricingConfig from '../models/PricingConfig.js';
import { getAuditRequestId } from '../services/adminAuditEvent.service.js';
import {
  calculateHourlyQuote,
  getCurrentPricingConfig,
  publishPricingVersion,
  toAdminPricing,
  toPublicPricing,
} from '../services/rekhaPricing.service.js';
import { REKHA_DEFAULT_HOURLY_CONFIG } from '../constants/rekha.js';
import logger from '../utils/logger.js';

const clientError = (error) => process.env.NODE_ENV === 'production' ? 'Internal Server Error' : error.message;

export const getPublicRekhaPricing = async (_req, res) => {
  try {
    const current = await getCurrentPricingConfig();
    if (!current) {
      return res.json({
        pricing: {
          version: 1,
          currency: 'INR',
          hourly: REKHA_DEFAULT_HOURLY_CONFIG,
          components: {
            REKHA_HALF: { amountPaise: 14900, availableForBooking: true },
            REKHA_FULL: { amountPaise: 24900, availableForBooking: true },
            REKHA_EXTRA_30: { amountPaise: 4000, availableForBooking: false },
          },
          refundPolicyVersion: 1,
        },
      });
    }
    res.json({ pricing: toPublicPricing(current) });
  } catch (error) {
    logger.error('getPublicRekhaPricing failed', { error });
    res.status(500).json({ message: clientError(error) });
  }
};

export const estimateRekhaBookingPrice = async (req, res) => {
  try {
    const { date, slotStart, offsetMinutes = 330, expectedHours, serviceType = 'hospital_visit', addons = [] } = req.body;
    const [year, month, day] = date.split('-').map(Number);
    const [hour, minute] = slotStart.split(':').map(Number);
    const startAt = new Date(Date.UTC(year, month - 1, day, hour, minute) - offsetMinutes * 60_000);
    const current = await getCurrentPricingConfig().catch(() => null);
    const quote = calculateHourlyQuote({
      startAt,
      expectedHours,
      offsetMinutes,
      serviceType,
      addons,
      config: current,
    });
    res.json({ estimate: quote });
  } catch (error) {
    if (error.code === 'REKHA_INVALID_HOURS') return res.status(400).json({ message: error.message });
    logger.error('estimateRekhaBookingPrice failed', { error });
    res.status(500).json({ message: clientError(error) });
  }
};

export const getAdminRekhaPricing = async (_req, res) => {
  try {
    const current = await getCurrentPricingConfig();
    if (!current) return res.status(503).json({ message: 'Rekha pricing is not configured.' });
    res.json({ pricing: toAdminPricing(current), updatedAt: current.createdAt, createdBy: current.createdBy });
  } catch (error) {
    logger.error('getAdminRekhaPricing failed', { error });
    res.status(500).json({ message: clientError(error) });
  }
};

export const getRekhaPricingHistory = async (req, res) => {
  try {
    const { beforeVersion, limit } = req.validatedQuery;
    const filter = beforeVersion ? { version: { $lt: beforeVersion } } : {};
    const versions = await PricingConfig.find(filter).sort({ version: -1 }).limit(limit).lean();
    res.json({ versions: versions.map((entry) => ({
      ...toAdminPricing(entry), createdAt: entry.createdAt, createdBy: entry.createdBy, requestId: entry.requestId,
    })) });
  } catch (error) {
    logger.error('getRekhaPricingHistory failed', { adminId: req.user?._id, error });
    res.status(500).json({ message: clientError(error) });
  }
};

export const publishRekhaPricing = async (req, res) => {
  try {
    const requestId = getAuditRequestId(req);
    const config = await publishPricingVersion({
      expectedVersion: req.body.expectedVersion,
      pricesPaise: req.body.pricesPaise,
      hourlyConfig: req.body.hourlyConfig,
      helperCommission: req.body.helperCommission,
      adminActorId: req.user._id,
      requestId,
    });
    res.status(201).json({ pricing: toAdminPricing(config), requestId });
  } catch (error) {
    if (error.code === 'PRICING_VERSION_CONFLICT' || error.code === 'PRICING_NO_CHANGE') {
      return res.status(409).json({ message: error.message, code: error.code });
    }
    logger.error('publishRekhaPricing failed', { adminId: req.user?._id, requestId: req.requestId, error });
    res.status(500).json({ message: clientError(error) });
  }
};
