import ScanConfig from '../models/ScanConfig.js';
import ScanConsentPolicy from '../models/ScanConsentPolicy.js';
import {
  OEJA_SCAN_DEFAULT_CONFIG,
  OEJA_SCAN_DEFAULT_CONSENT_POLICIES,
  computeConsentTextHash,
} from '../constants/oejaScan.js';

export async function getActiveScanConfig() {
  let config = await ScanConfig.findOne({ configKey: 'default' });
  if (!config) {
    config = await ScanConfig.create({ ...OEJA_SCAN_DEFAULT_CONFIG });
  }
  return config;
}

export async function updateScanConfig(updates, adminUserId) {
  const config = await getActiveScanConfig();
  const allowedFields = [
    'acceptedModalities',
    'allowXrayFilmPhotoWithWarning',
    'blockPregnancyUltrasoundPcpndt',
    'normalSlaMinutes',
    'urgentSlaMinutes',
    'autoReassignThresholdPercent',
    'slaAlertThresholdPercent',
    'signedUrlTtlSeconds',
    'retentionDays',
    'pricingInr',
    'redFlagKeywords',
    'intakeQuestions',
    'grievanceOfficer',
  ];

  for (const field of allowedFields) {
    if (updates[field] !== undefined) {
      config[field] = updates[field];
    }
  }
  config.updatedBy = adminUserId;
  await config.save();
  return config;
}

export async function ensureConsentPolicies() {
  const existing = await ScanConsentPolicy.find({ isActive: true });
  if (existing && existing.length >= OEJA_SCAN_DEFAULT_CONSENT_POLICIES.length) {
    return existing;
  }

  const seeded = [];
  for (const p of OEJA_SCAN_DEFAULT_CONSENT_POLICIES) {
    const textHash = computeConsentTextHash(p);
    const doc = await ScanConsentPolicy.findOneAndUpdate(
      { consentType: p.consentType, version: p.version },
      { ...p, textHash, isActive: true },
      { upsert: true, new: true }
    );
    seeded.push(doc);
  }
  return seeded;
}

export function calculateCaseQuoteInr({ modality = 'CR', turnaroundTier = 'normal_24h', includePaidVault = false, config = OEJA_SCAN_DEFAULT_CONFIG }) {
  const pricing = config?.pricingInr || OEJA_SCAN_DEFAULT_CONFIG.pricingInr;
  const modKey = String(modality || 'DEFAULT').toUpperCase();
  const basePrice = Number(pricing[modKey] ?? pricing.DEFAULT ?? 299);
  const urgentSurcharge = turnaroundTier === 'urgent_1h' ? Number(pricing.urgentSurchargeInr ?? 200) : 0;
  const vaultAddOn = includePaidVault ? Number(pricing.paidVaultAnnualInr ?? 99) : 0;
  const total = basePrice + urgentSurcharge + vaultAddOn;
  const slaMinutes =
    turnaroundTier === 'urgent_1h'
      ? Number(config?.urgentSlaMinutes ?? 60)
      : Number(config?.normalSlaMinutes ?? 1440);

  return {
    price: total,
    currency: 'INR',
    slaMinutes,
    breakdown: {
      basePrice,
      urgentSurcharge,
      vaultAddOn,
      tax: 0,
      discount: 0,
    },
  };
}

export default {
  getActiveScanConfig,
  updateScanConfig,
  ensureConsentPolicies,
  calculateCaseQuoteInr,
};
