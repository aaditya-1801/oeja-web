import Consent from '../models/Consent.js';
import ScanCase from '../models/ScanCase.js';
import ScanItem from '../models/ScanItem.js';
import ScanIdentityVault from '../models/ScanIdentityVault.js';
import ScanResearchWithdrawal from '../models/ScanResearchWithdrawal.js';
import CareContext from '../models/CareContext.js';
import storageService from './storage.service.js';
import { ensureConsentPolicies } from './scanConfig.service.js';
import { recordScanAuditEvent } from './scanAudit.service.js';

const CANONICAL_CONSENT_MAP = {
  second_opinion: 'second_opinion',
  scan_review: 'second_opinion',
  research: 'research',
  research_anonymized: 'research',
  abha_link: 'abha_link',
  abha_share: 'abha_link',
  paid_vault: 'paid_vault',
};

export const RESEARCH_WITHDRAWAL_NOTICE =
  'Your Research Copy has been deleted and excluded from all future research datasets. If your scan has already been used in research, that use cannot be undone.';

/**
 * Step 3: Record explicit, never-pre-ticked DPDP consents for a ScanCase.
 * Blocks all processing if `second_opinion` is not explicitly granted.
 */
export async function recordCaseConsents({
  scanCase,
  consentsInput = {},
  language = 'en',
  actorUserId,
  actorRole = 'Patient',
  givenByRelationship = 'self',
  isMinorOrManaged = false,
  ipAddress = '',
  userAgent = '',
  device = '',
}) {
  const policies = await ensureConsentPolicies();
  const policyByType = new Map(policies.map((p) => [p.consentType, p]));

  // Normalize incoming consent booleans (only explicit true counts as granted)
  const normalized = {
    second_opinion: false,
    research: false,
    abha_link: false,
    paid_vault: false,
  };

  for (const [key, value] of Object.entries(consentsInput || {})) {
    const canonical = CANONICAL_CONSENT_MAP[key];
    if (canonical && value === true) {
      normalized[canonical] = true;
    }
  }

  if (!normalized.second_opinion) {
    const err = new Error(
      'Second-opinion clinical review consent is required. No scan processing can start without explicit consent.'
    );
    err.statusCode = 400;
    err.code = 'CONSENT_REQUIRED';
    throw err;
  }

  const consentRefs = [];
  const createdRecords = [];

  for (const consentType of ['second_opinion', 'research', 'abha_link', 'paid_vault']) {
    const granted = Boolean(normalized[consentType]);
    const policy = policyByType.get(consentType);

    const record = new Consent({
      patient: scanCase.patient,
      case: scanCase._id,
      purpose: consentType,
      granted,
      textVersion: policy?.version || 'v1.0-2026-10',
      textHash: policy?.textHash || '',
      language: language === 'hi' ? 'hi' : 'en',
      device: device || userAgent || 'web',
      givenBy: actorUserId,
      givenByRelationship: givenByRelationship || 'self',
      isMinorOrManaged: Boolean(isMinorOrManaged),
      researchIrreversibleNoticeAck: consentType === 'research' ? granted : false,
      ipAddress,
      userAgent,
      consentedAt: new Date(),
    });
    await record.save();
    createdRecords.push(record);

    consentRefs.push({
      consentId: record._id,
      consentType,
      agreed: granted,
      textVersion: record.textVersion,
      textHash: record.textHash,
      language: record.language,
      consentedAt: record.consentedAt,
      ipAddress,
    });
  }

  scanCase.consentRefs = consentRefs;
  scanCase.secondOpinionConsented = true;
  scanCase.researchConsented = normalized.research;
  scanCase.abhaConsented = normalized.abha_link;
  scanCase.paidVaultConsented = normalized.paid_vault;

  if (normalized.paid_vault) {
    scanCase.retention = {
      ...(scanCase.retention || {}),
      paidVaultStatus: 'active',
    };
  }

  if (['started', 'created', 'uploaded'].includes(scanCase.status)) {
    scanCase.status = 'consented';
  }
  await scanCase.save();

  await recordScanAuditEvent({
    action: 'CONSENTS_RECORDED',
    caseId: scanCase._id,
    caseNo: scanCase.caseNo,
    actorUser: actorUserId,
    actorRole,
    copyType: 'clinical',
    reason: 'Patient/guardian recorded DPDP consents',
    ipAddress,
    device: device || userAgent,
    metadata: {
      second_opinion: normalized.second_opinion,
      research: normalized.research,
      abha_link: normalized.abha_link,
      paid_vault: normalized.paid_vault,
      language,
      versions: consentRefs.map((c) => `${c.consentType}:${c.textVersion}`),
    },
  });

  return { scanCase, consents: createdRecords };
}

/**
 * Withdraw optional research consent (Settings -> Withdraw Research Consent).
 * Deletes Copy 3 files immediately, marks Identity Vault & ScanCase excluded,
 * and inserts a ScanResearchWithdrawal record checked by every future export run.
 */
export async function withdrawResearchConsent({
  patientUserId,
  caseId = null,
  withdrawnBy,
  reason = 'Withdrawn by patient in Settings',
  ipAddress = '',
  device = '',
}) {
  const caseFilter = caseId
    ? { _id: caseId, patient: patientUserId }
    : { patient: patientUserId };

  const targetCases = await ScanCase.find(caseFilter);
  let deletedFilesCount = 0;
  const withdrawalRecords = [];

  for (const scanCase of targetCases) {
    const items = await ScanItem.find({ case: scanCase._id });
    for (const item of items) {
      if (item.researchCopy?.created && item.researchCopy?.fileKey && !item.researchCopy?.deletedAt) {
        try {
          await storageService.deleteFile(
            item.researchCopy.bucket || storageService.buckets.RESEARCH,
            item.researchCopy.fileKey
          );
          deletedFilesCount += 1;
        } catch {
          // File may already be deleted
        }
        item.researchCopy.deletedAt = new Date();
        item.researchCopy.created = false;
        await item.save();
      }
    }

    scanCase.researchConsented = false;
    scanCase.copies = {
      ...(scanCase.copies || {}),
      researchReady: false,
      researchCopyDeletedAt: new Date(),
    };
    await scanCase.save();

    // Update Consent rows
    const activeConsents = await Consent.find({
      patient: patientUserId,
      case: scanCase._id,
      purpose: { $in: ['research', 'research_anonymized'] },
    });
    for (const c of activeConsents) {
      c.granted = false;
      c.withdrawnAt = new Date();
      c.withdrawalReason = reason;
      await c.save();
    }

    // Mark identity vault excluded
    const vaultEntry = await ScanIdentityVault.findOne({ case: scanCase._id });
    if (vaultEntry) {
      vaultEntry.researchExcluded = true;
      vaultEntry.researchExcludedAt = new Date();
      await vaultEntry.save();
    }

    const withdrawal = new ScanResearchWithdrawal({
      patient: patientUserId,
      case: scanCase._id,
      researchCode: scanCase.researchCode || vaultEntry?.researchCode || '',
      scope: caseId ? 'single_case' : 'all_patient_cases',
      reason,
      withdrawnBy,
      withdrawnAt: new Date(),
      researchFilesDeletedCount: deletedFilesCount,
      priorUseNoticeShown: true,
    });
    await withdrawal.save();
    withdrawalRecords.push(withdrawal);

    await recordScanAuditEvent({
      action: 'RESEARCH_CONSENT_WITHDRAWN',
      caseId: scanCase._id,
      caseNo: scanCase.caseNo,
      actorUser: withdrawnBy,
      actorRole: 'Patient',
      copyType: 'research',
      reason,
      ipAddress,
      device,
      metadata: {
        researchCode: scanCase.researchCode || '',
        deletedFilesCount,
      },
    });
  }

  // Even if the patient has no cases yet, record withdrawal preference
  if (targetCases.length === 0) {
    const withdrawal = new ScanResearchWithdrawal({
      patient: patientUserId,
      scope: 'all_patient_cases',
      reason,
      withdrawnBy,
      withdrawnAt: new Date(),
      researchFilesDeletedCount: 0,
      priorUseNoticeShown: true,
    });
    await withdrawal.save();
    withdrawalRecords.push(withdrawal);
  }

  return {
    success: true,
    casesUpdated: targetCases.length,
    deletedFilesCount,
    notice: RESEARCH_WITHDRAWAL_NOTICE,
    withdrawals: withdrawalRecords,
  };
}

/**
 * Revoke optional ABHA link consent for a case or patient.
 */
export async function revokeAbhaConsent({
  patientUserId,
  caseId,
  actorUserId,
  reason = 'ABHA link revoked by patient',
  ipAddress = '',
  device = '',
}) {
  const scanCase = await ScanCase.findOne({ _id: caseId, patient: patientUserId });
  if (!scanCase) {
    const err = new Error('Scan case not found');
    err.statusCode = 404;
    throw err;
  }

  scanCase.abhaConsented = false;
  scanCase.abhaLink = {
    ...(scanCase.abhaLink || {}),
    linkedM2: false,
    revokedAt: new Date(),
  };
  await scanCase.save();

  const careContexts = await CareContext.find({ case: scanCase._id });
  for (const cc of careContexts) {
    cc.status = 'unlinked';
    cc.revokedAt = new Date();
    await cc.save();
  }

  const consents = await Consent.find({
    case: scanCase._id,
    purpose: { $in: ['abha_link', 'abha_share'] },
  });
  for (const c of consents) {
    c.granted = false;
    c.withdrawnAt = new Date();
    c.withdrawalReason = reason;
    await c.save();
  }

  await recordScanAuditEvent({
    action: 'ABHA_LINK_REVOKED',
    caseId: scanCase._id,
    caseNo: scanCase.caseNo,
    actorUser: actorUserId,
    actorRole: 'Patient',
    copyType: 'clinical',
    reason,
    ipAddress,
    device,
  });

  return { success: true, case: scanCase };
}

export default {
  recordCaseConsents,
  withdrawResearchConsent,
  revokeAbhaConsent,
  RESEARCH_WITHDRAWAL_NOTICE,
};
