import mongoose from 'mongoose';
import ConsentVersion, { CONSENT_TYPES } from '../models/ConsentVersion.js';
import Consent from '../models/Consent.js';
import AuditLog from '../models/AuditLog.js';
import logger from '../utils/logger.js';

export { CONSENT_TYPES };

const OBJECT_ID_REGEX = /^[a-f0-9]{24}$/i;

/**
 * Thrown by `consent.require()` when a patient lacks an active, non-withdrawn
 * consent for the current active ConsentVersion. Mapped to HTTP 409 by
 * `errorHandler` so the frontend `<ConsentGate/>` can prompt and replay.
 */
export class ConsentRequiredError extends Error {
  constructor(type, version, message) {
    super(message || `Consent required for ${type} (v${version})`);
    this.name = 'ConsentRequiredError';
    this.statusCode = 409;
    this.code = 'CONSENT_REQUIRED';
    this.type = type;
    this.version = version;
  }
}

/**
 * Domain error for consent endpoint validation and state conflicts
 * (e.g. 400 invalid type, 404 missing active consent, 409 version mismatch).
 */
export class ConsentServiceError extends Error {
  constructor(statusCode, code, message) {
    super(message);
    this.name = 'ConsentServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

/**
 * Validates that `type` belongs to the closed CONSENT_TYPES allow-list.
 * Prevents NoSQL operator injection and arbitrary string queries.
 */
export const assertValidConsentType = (type) => {
  if (typeof type !== 'string' || !CONSENT_TYPES.includes(type)) {
    throw new ConsentServiceError(
      400,
      'INVALID_CONSENT_TYPE',
      `Invalid consent type. Allowed types: ${CONSENT_TYPES.join(', ')}`
    );
  }
};

/**
 * Validates a patient ObjectId string or mongoose.Types.ObjectId instance.
 */
const normalizeObjectId = (id, label = 'patientId') => {
  const str = id ? String(id) : '';
  if (!OBJECT_ID_REGEX.test(str) || !mongoose.Types.ObjectId.isValid(str)) {
    throw new ConsentServiceError(400, 'INVALID_IDENTIFIER', `Invalid ${label}`);
  }
  return str;
};

/**
 * Writes a non-PII consent audit entry matching `AuditLog.js` schema.
 * Failure to write audit metadata is logged but does not mask legal state.
 */
const writeConsentAudit = async ({ action, performedBy, targetPatient, consentId, type, version, onBehalf, ip, requestId }) => {
  try {
    await AuditLog.create({
      action,
      performedBy,
      targetPatient,
      details: JSON.stringify({
        consentId: consentId ? String(consentId) : null,
        type,
        version,
        onBehalf: Boolean(onBehalf),
        ip: ip || 'unknown',
        requestId: requestId || null,
      }),
    });
  } catch (error) {
    logger.warn('Consent audit log write failed', {
      action,
      type,
      errorName: error.name,
    });
  }
};

/**
 * Fetches the latest active ConsentVersion for `type`.
 */
export const getActiveConsentVersion = async (type) => {
  assertValidConsentType(type);

  const activeVersion = await ConsentVersion.findOne({ type, isActive: true })
    .sort({ version: -1 })
    .lean();

  if (!activeVersion) {
    throw new ConsentServiceError(
      404,
      'CONSENT_VERSION_NOT_FOUND',
      `No active consent wording configured for "${type}"`
    );
  }

  return activeVersion;
};

/**
 * Enforces that `patientId` has an active, non-withdrawn `granted: true`
 * receipt for the latest active version of `type`.
 *
 * Throws `ConsentRequiredError` (409) when missing, refused, withdrawn, or
 * superseded by a newer ConsentVersion.
 */
export const requireConsent = async (patientId, type) => {
  const validPatientId = normalizeObjectId(patientId, 'patientId');
  assertValidConsentType(type);

  const activeVersion = await ConsentVersion.findOne({ type, isActive: true })
    .sort({ version: -1 })
    .lean();

  if (!activeVersion) {
    throw new ConsentServiceError(
      500,
      'CONSENT_CONFIGURATION_MISSING',
      `Active ConsentVersion missing for "${type}". Run seed-consent-versions.`
    );
  }

  // Query the most recent receipt for the active version on this append-only ledger.
  const latestConsent = await Consent.findOne({
    patient: validPatientId,
    type,
    version: activeVersion.version,
  })
    .sort({ at: -1 })
    .lean();

  if (!latestConsent || latestConsent.granted !== true || latestConsent.withdrawnAt !== null) {
    throw new ConsentRequiredError(type, activeVersion.version);
  }

  return latestConsent;
};

/**
 * Convenience namespace matching `consent.require(patientId, type)`.
 */
export const consent = {
  require: requireConsent,
};

/**
 * Lists all active consent types and the patient's latest status for each.
 */
export const listConsentsForPatient = async (patientId) => {
  const validPatientId = normalizeObjectId(patientId, 'patientId');

  // Fetch all active wording definitions; sort descending so first seen per type is latest.
  const activeVersions = await ConsentVersion.find({ isActive: true })
    .sort({ type: 1, version: -1 })
    .lean();

  const latestVersionByType = new Map();
  for (const ver of activeVersions) {
    if (!latestVersionByType.has(ver.type)) {
      latestVersionByType.set(ver.type, ver);
    }
  }

  // Fetch all consent receipts for this patient sorted newest-first.
  const receipts = await Consent.find({ patient: validPatientId })
    .sort({ at: -1 })
    .lean();

  const latestReceiptByTypeVersion = new Map();
  for (const receipt of receipts) {
    const key = `${receipt.type}:${receipt.version}`;
    if (!latestReceiptByTypeVersion.has(key)) {
      latestReceiptByTypeVersion.set(key, receipt);
    }
  }

  const items = [];
  for (const [type, ver] of latestVersionByType.entries()) {
    const receipt = latestReceiptByTypeVersion.get(`${type}:${ver.version}`) || null;

    let status = 'not_granted';
    if (receipt) {
      if (receipt.withdrawnAt !== null) {
        status = 'withdrawn';
      } else if (receipt.granted === true) {
        status = 'granted';
      }
    }

    items.push({
      type,
      version: ver.version,
      textEn: ver.textEn,
      textHi: ver.textHi,
      guardianTextEn: ver.guardianTextEn,
      guardianTextHi: ver.guardianTextHi,
      status,
      at: receipt?.at || null,
      withdrawnAt: receipt?.withdrawnAt || null,
      grantedBy: receipt?.grantedBy ? String(receipt.grantedBy) : null,
      onBehalf: receipt ? Boolean(receipt.onBehalf) : false,
    });
  }

  return items;
};

/**
 * Appends a new immutable Consent receipt for `patientId`.
 * Never updates or overwrites existing Consent documents.
 */
export const recordConsent = async ({
  patientId,
  grantedByUserId,
  onBehalf,
  type,
  granted,
  version,
  ip,
  requestId,
}) => {
  const validPatientId = normalizeObjectId(patientId, 'patientId');
  const validUserId = normalizeObjectId(grantedByUserId, 'grantedByUserId');
  assertValidConsentType(type);

  if (typeof granted !== 'boolean') {
    throw new ConsentServiceError(400, 'INVALID_GRANTED_FLAG', '`granted` must be a strict boolean');
  }

  const activeVersion = await getActiveConsentVersion(type);

  // Reject stale modal versions so a user cannot sign outdated legal text.
  if (version !== undefined && version !== activeVersion.version) {
    throw new ConsentServiceError(
      409,
      'CONSENT_VERSION_MISMATCH',
      `Consent version ${version} is outdated; active version is ${activeVersion.version}`
    );
  }

  const receipt = await Consent.create({
    patient: validPatientId,
    type,
    version: activeVersion.version,
    granted,
    grantedBy: validUserId,
    onBehalf: Boolean(onBehalf),
    at: new Date(),
    ip: ip || '0.0.0.0',
    withdrawnAt: null,
  });

  await writeConsentAudit({
    action: granted ? 'CONSENT_GRANTED' : 'CONSENT_REFUSED',
    performedBy: validUserId,
    targetPatient: validPatientId,
    consentId: receipt._id,
    type,
    version: activeVersion.version,
    onBehalf,
    ip,
    requestId,
  });

  return receipt;
};

/**
 * Withdraws the active granted consent for `(patientId, type)` by setting
 * `withdrawnAt` in place, preserving all original legal proof fields.
 */
export const withdrawConsent = async ({
  patientId,
  withdrawnByUserId,
  type,
  ip,
  requestId,
}) => {
  const validPatientId = normalizeObjectId(patientId, 'patientId');
  const validUserId = normalizeObjectId(withdrawnByUserId, 'withdrawnByUserId');
  assertValidConsentType(type);

  const activeConsent = await Consent.findOne({
    patient: validPatientId,
    type,
    granted: true,
    withdrawnAt: null,
  }).sort({ at: -1 });

  if (!activeConsent) {
    throw new ConsentServiceError(
      404,
      'NO_ACTIVE_CONSENT',
      `No active granted consent found for "${type}"`
    );
  }

  activeConsent.withdrawnAt = new Date();
  await activeConsent.save();

  await writeConsentAudit({
    action: 'CONSENT_WITHDRAWN',
    performedBy: validUserId,
    targetPatient: validPatientId,
    consentId: activeConsent._id,
    type,
    version: activeConsent.version,
    onBehalf: activeConsent.onBehalf,
    ip,
    requestId,
  });

  return activeConsent;
};
