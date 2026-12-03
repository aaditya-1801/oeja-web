import Patient from '../models/Patient.js';
import { hasActiveVaultConsent } from '../services/vaultConsent.service.js';
import { getPatientVaultPlanStatus } from '../services/vaultPlan.service.js';

export const requireVaultConsent = (purpose = 'vault_keep') => async (req, res, next) => {
  try {
    const active = await hasActiveVaultConsent(req.user._id, purpose);
    if (!active) {
      return res.status(403).json({
        code: 'VAULT_CONSENT_REQUIRED',
        purpose,
        message:
          purpose === 'vault_keep'
            ? 'Please grant vault_keep consent before saving records in Oeja Vault.'
            : 'Please grant abha_share consent before sharing records via ABHA.',
      });
    }
    return next();
  } catch (error) {
    return next(error);
  }
};

export const requireVaultPlan = ({ allowGraceReadOnly = false } = {}) => async (req, res, next) => {
  try {
    // Allow opt-out via env strictly for legacy tests if needed
    if (process.env.VAULT_ENFORCE_PLAN === 'false') {
      return next();
    }

    const patient = await Patient.findOne({ user: req.user._id }).select('_id').lean();
    if (!patient) {
      return res.status(404).json({ message: 'Patient profile not found.' });
    }

    const planStatus = await getPatientVaultPlanStatus(patient._id);
    req.vaultPlanStatus = planStatus;

    if (allowGraceReadOnly) {
      if (!planStatus.canRead) {
        return res.status(402).json({
          code: 'VAULT_PLAN_REQUIRED',
          planStatus: planStatus.status,
          message:
            'An active Oeja Family Plan (₹199 or ₹499/month) or 60-day grace period is required to access Vault files.',
        });
      }
      return next();
    }

    if (!planStatus.canWrite) {
      return res.status(402).json({
        code: planStatus.isGrace ? 'VAULT_GRACE_READ_ONLY' : 'VAULT_PLAN_REQUIRED',
        planStatus: planStatus.status,
        graceDaysRemaining: planStatus.graceDaysRemaining,
        message: planStatus.isGrace
          ? `Your Vault is in its 60-day grace period (${planStatus.graceDaysRemaining} days left). You can view and download existing files, or renew your plan to upload new records.`
          : 'Subscribe to an Oeja Family Plan (₹199 or ₹499/month) to upload and store records in Oeja Vault.',
      });
    }

    return next();
  } catch (error) {
    return next(error);
  }
};
