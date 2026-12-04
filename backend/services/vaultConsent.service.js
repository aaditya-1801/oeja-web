import Consent from '../models/Consent.js';
import CareContext from '../models/CareContext.js';
import MedicalRecord from '../models/MedicalRecord.js';
import Patient from '../models/Patient.js';
import {
  VAULT_CONSENT_POLICIES,
  VAULT_CONSENT_PURPOSES,
  computeVaultConsentHash,
} from '../constants/vault.js';
import { recordVaultAudit } from '../utils/vaultFileSecurity.js';

export const resolvePatientContext = async (userOrPatientId) => {
  if (!userOrPatientId) return null;
  let patient = await Patient.findOne({ user: userOrPatientId }).lean();
  if (!patient) {
    patient = await Patient.findById(userOrPatientId).lean();
  }
  return patient;
};

export const getVaultConsentsState = async (userId) => {
  const patient = await resolvePatientContext(userId);
  const resolvedUserId = patient?.user || userId;

  const latest = {};
  for (const purpose of VAULT_CONSENT_PURPOSES) {
    const doc = await Consent.findOne({
      patient: resolvedUserId,
      purpose,
    })
      .sort({ createdAt: -1 })
      .lean();

    const policy = VAULT_CONSENT_POLICIES[purpose];
    latest[purpose] = {
      purpose,
      granted: Boolean(doc && doc.granted && !doc.withdrawnAt),
      consentedAt: doc?.consentedAt || null,
      withdrawnAt: doc?.withdrawnAt || null,
      version: doc?.textVersion || policy.version,
      language: doc?.language || 'en',
      policy,
    };
  }

  return latest;
};

export const hasActiveVaultConsent = async (userId, purpose) => {
  if (!VAULT_CONSENT_PURPOSES.includes(purpose)) {
    throw new Error(`Unsupported Vault consent purpose: ${purpose}`);
  }
  const patient = await resolvePatientContext(userId);
  const resolvedUserId = patient?.user || userId;

  const latest = await Consent.findOne({
    patient: resolvedUserId,
    purpose,
  })
    .sort({ createdAt: -1 })
    .lean();

  return Boolean(latest && latest.granted && !latest.withdrawnAt);
};

export const setVaultConsent = async ({
  userId,
  purpose,
  granted,
  language = 'en',
  reason = '',
  req = null,
}) => {
  if (!VAULT_CONSENT_PURPOSES.includes(purpose)) {
    const err = new Error(`Invalid consent purpose. Expected: ${VAULT_CONSENT_PURPOSES.join(', ')}`);
    err.status = 400;
    throw err;
  }

  const patient = await resolvePatientContext(userId);
  if (!patient) {
    const err = new Error('Patient profile not found.');
    err.status = 404;
    throw err;
  }

  const policy = VAULT_CONSENT_POLICIES[purpose];
  const now = new Date();

  const doc = await Consent.create({
    patient: patient.user,
    patientProfile: patient._id,
    purpose,
    granted: Boolean(granted),
    textVersion: policy.version,
    textHash: computeVaultConsentHash(policy),
    language: language === 'hi' ? 'hi' : 'en',
    givenBy: req?.user?._id || patient.user,
    ipAddress: req?.ip || req?.socket?.remoteAddress || '',
    userAgent: String(req?.get?.('user-agent') || '').slice(0, 200),
    consentedAt: now,
    withdrawnAt: granted ? null : now,
    withdrawalReason: granted ? '' : String(reason || '').slice(0, 300),
  });

  // Withdrawing abha_share immediately stops outbound ABHA sharing and pauses CareContexts
  if (purpose === 'abha_share' && !granted) {
    await CareContext.updateMany(
      {
        $or: [{ patient: patient.user }, { patientProfile: patient._id }],
        status: 'linked',
      },
      {
        $set: { status: 'unlinked', revokedAt: now },
      }
    );

    await MedicalRecord.updateMany(
      {
        patient: patient._id,
        'abhaSync.status': { $in: ['registered', 'shared'] },
      },
      {
        $set: { 'abhaSync.status': 'paused' },
      }
    );
  }

  await recordVaultAudit({
    req,
    action: granted ? 'VAULT_CONSENT_GRANTED' : 'VAULT_CONSENT_WITHDRAWN',
    performedBy: req?.user?._id || patient.user,
    targetPatient: patient._id,
    details: `Consent ${purpose} was ${granted ? 'granted' : 'withdrawn'}.`,
    metadata: { purpose, granted: Boolean(granted), version: policy.version },
  });

  return doc;
};
