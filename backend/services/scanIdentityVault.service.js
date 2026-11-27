import crypto from 'crypto';
import ScanIdentityVault from '../models/ScanIdentityVault.js';
import ScanCase from '../models/ScanCase.js';
import { recordScanAuditEvent } from './scanAudit.service.js';

/**
 * Generates a secure random code (e.g. OP-7F3K9Q2M or OR-9M2P4X8K).
 * NEVER derived from patient name, phone, DOB, or Aadhaar (Build Plan Step 5).
 */
export function generateSecureRandomCode(prefix = 'OP') {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const bytes = crypto.randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return `${prefix}-${out}`;
}

/**
 * Computes or retrieves a single secret date-shift value per patient (used ONLY for Copy 3).
 * Always shifts dates backward by 31..365 days so future dates are never produced.
 */
async function getOrCreatePatientDateShift(patientUserId) {
  const existing = await ScanIdentityVault.findOne({ patient: patientUserId });
  if (existing && typeof existing.dateShiftDays === 'number') {
    return existing.dateShiftDays;
  }
  return -crypto.randomInt(31, 366);
}

/**
 * Provision or fetch Identity Vault entry for a ScanCase.
 */
export async function provisionCaseIdentityCodes({
  scanCase,
  clinicalIdentitySnapshot = {},
  includeResearchCode = false,
}) {
  let vaultEntry = await ScanIdentityVault.findOne({ case: scanCase._id });

  if (!vaultEntry) {
    const oejaCode = scanCase.oejaCode || generateSecureRandomCode('OP');
    const researchCode = includeResearchCode
      ? scanCase.researchCode || generateSecureRandomCode('OR')
      : undefined;
    const dateShiftDays = await getOrCreatePatientDateShift(scanCase.patient);

    vaultEntry = new ScanIdentityVault({
      patient: scanCase.patient,
      case: scanCase._id,
      oejaCode,
      researchCode,
      dateShiftDays,
      clinicalIdentitySnapshot,
      researchExcluded: false,
    });
    await vaultEntry.save();

    scanCase.oejaCode = oejaCode;
    if (researchCode) {
      scanCase.researchCode = researchCode;
    }
    await scanCase.save();
  } else if (includeResearchCode && !vaultEntry.researchCode && !vaultEntry.researchExcluded) {
    const researchCode = generateSecureRandomCode('OR');
    vaultEntry.researchCode = researchCode;
    await vaultEntry.save();
    scanCase.researchCode = researchCode;
    await scanCase.save();
  }

  return vaultEntry;
}

/**
 * Controlled lookup into Identity Vault.
 * Researchers are STRICTLY blocked. Every admin/ops lookup requires a non-empty reason
 * and writes an append-only ScanAuditEvent (Build Plan Step 5 & 7).
 */
export async function lookupIdentityVault({
  query,
  actorUser,
  actorRole,
  reason,
  breakGlass = false,
  ipAddress = '',
  device = '',
}) {
  const normalizedRole = String(actorRole || '').toLowerCase();
  if (normalizedRole === 'researcher') {
    await recordScanAuditEvent({
      action: 'IDENTITY_VAULT_ACCESS_DENIED',
      actorUser,
      actorRole,
      copyType: 'identity_vault',
      reason: 'Researcher attempted to read Identity Vault',
      ipAddress,
      device,
      metadata: { query },
    });
    const err = new Error('Forbidden: Researchers cannot access the Identity Vault.');
    err.statusCode = 403;
    throw err;
  }

  if (!['admin', 'ops', 'system'].includes(normalizedRole)) {
    const err = new Error('Forbidden: Identity Vault lookup is restricted to authorized Ops/Admin.');
    err.statusCode = 403;
    throw err;
  }

  if (!reason || String(reason).trim().length < 6) {
    const err = new Error('A documented reason (at least 6 characters) is mandatory to query the Identity Vault.');
    err.statusCode = 400;
    throw err;
  }

  const filter = {};
  if (query.oejaCode) filter.oejaCode = query.oejaCode;
  else if (query.researchCode) filter.researchCode = query.researchCode;
  else if (query.caseId) filter.case = query.caseId;
  else {
    const err = new Error('Provide oejaCode, researchCode, or caseId for Identity Vault lookup.');
    err.statusCode = 400;
    throw err;
  }

  const entry = await ScanIdentityVault.findOne(filter);
  const scanCase = entry ? await ScanCase.findById(entry.case) : null;

  await recordScanAuditEvent({
    action: breakGlass ? 'IDENTITY_VAULT_BREAK_GLASS_LOOKUP' : 'IDENTITY_VAULT_LOOKUP',
    caseId: entry?.case || null,
    caseNo: scanCase?.caseNo || '',
    actorUser,
    actorRole,
    copyType: 'identity_vault',
    reason: String(reason).trim(),
    breakGlass: Boolean(breakGlass),
    ipAddress,
    device,
    metadata: { lookupFilter: filter, found: Boolean(entry) },
  });

  return entry;
}

export default {
  generateSecureRandomCode,
  provisionCaseIdentityCodes,
  lookupIdentityVault,
};
