/**
 * scanRetention.service.js
 * Background workers for Build Plan Steps 7, 8 & Slide 34:
 * 1. Turnaround SLA monitor & auto-reassignment for unread cases (1h urgent / 24h normal).
 * 2. 90-day post-sign Radiologist Copy (Copy 2) deletion.
 * 3. Two-layer Clinical Copy lifecycle transition (30d hot -> 3-year Glacier Deep Archive).
 */

import ScanCase from '../models/ScanCase.js';
import ScanItem from '../models/ScanItem.js';
import ScanOpsTask from '../models/ScanOpsTask.js';
import RadiologistProfile from '../models/RadiologistProfile.js';
import storageService from './storage.service.js';
import { getActiveScanConfig } from './scanConfig.service.js';
import { recordScanAuditEvent } from './scanAudit.service.js';
import logger from '../utils/logger.js';

/**
 * Deletes expired Copy 2 (Radiologist Copy) files 90 days after report sign-off.
 */
export async function runRadiologistCopyPurge(now = new Date()) {
  const expiredCases = await ScanCase.find({
    'copies.radiologistCopyDeleteAt': { $lte: now },
    'copies.radiologistCopyDeletedAt': { $exists: false },
  });

  let deletedFiles = 0;
  let purgedCases = 0;

  for (const scanCase of expiredCases) {
    const items = await ScanItem.find({ case: scanCase._id });
    for (const item of items) {
      if (item.radiologistCopy?.created && item.radiologistCopy?.fileKey && !item.radiologistCopy?.deletedAt) {
        try {
          await storageService.deleteFile(
            item.radiologistCopy.bucket || storageService.buckets.RADIOLOGIST,
            item.radiologistCopy.fileKey
          );
          deletedFiles += 1;
        } catch {
          // File already removed
        }
        item.radiologistCopy.deletedAt = now;
        item.radiologistCopy.created = false;
        await item.save();
      }
    }

    scanCase.copies.radiologistReady = false;
    scanCase.copies.radiologistCopyDeletedAt = now;
    await scanCase.save();
    purgedCases += 1;

    await recordScanAuditEvent({
      action: 'RADIOLOGIST_COPY_90D_DELETED',
      caseId: scanCase._id,
      caseNo: scanCase.caseNo,
      actorRole: 'system',
      copyType: 'radiologist',
      reason: 'Automated 90-day post-sign deletion policy executed.',
      metadata: { deletedFiles },
    });
  }

  return { purgedCases, deletedFiles };
}

/**
 * Transitions Clinical Copy from 30-day hot tier -> Glacier Deep Archive (~3-year Legal Record).
 */
export async function runClinicalRetentionTransition(now = new Date()) {
  const candidates = await ScanCase.find({
    'retention.storageTier': 'standard_hot',
    'retention.hotUntil': { $lte: now },
  });

  let transitioned = 0;
  for (const scanCase of candidates) {
    scanCase.retention.storageTier = 'glacier_deep_archive';
    await scanCase.save();
    transitioned += 1;

    await recordScanAuditEvent({
      action: 'CLINICAL_COPY_ARCHIVED_GLACIER',
      caseId: scanCase._id,
      caseNo: scanCase.caseNo,
      actorRole: 'system',
      copyType: 'clinical',
      reason: '30-day hot window ended; transitioned Legal Record to Glacier Deep Archive (~3 yrs).',
      metadata: { paidVaultActive: scanCase.retention.paidVaultStatus === 'active' },
    });
  }

  return { transitioned };
}

/**
 * Step 8: Checks reading cases approaching SLA deadline and auto-reassigns if unsigned.
 */
export async function runTurnaroundAutoReassignCheck(now = new Date()) {
  const config = await getActiveScanConfig();
  const thresholdFraction = (config.autoReassignThresholdPercent || 80) / 100;

  const readingCases = await ScanCase.find({
    status: 'reading',
    dueAt: { $exists: true },
  });

  let reassignedCount = 0;
  for (const scanCase of readingCases) {
    const startMs = (scanCase.assignedAt || scanCase.createdAt).getTime();
    const dueMs = new Date(scanCase.dueAt).getTime();
    const totalWindow = Math.max(dueMs - startMs, 60 * 1000);
    const elapsedFraction = (now.getTime() - startMs) / totalWindow;

    if (elapsedFraction >= thresholdFraction) {
      const prevRad = scanCase.assignedRadiologist;
      const altProfile = await RadiologistProfile.findOne({
        verificationStatus: 'verified',
        isAvailable: true,
        ...(prevRad ? { user: { $ne: prevRad } } : {}),
      });

      scanCase.reassignmentHistory.push({
        fromRadiologist: prevRad || undefined,
        toRadiologist: altProfile ? altProfile.user : undefined,
        reason: `Auto-reassigned at ${Math.round(elapsedFraction * 100)}% turnaround SLA elapsed`,
        reassignedAt: now,
      });
      scanCase.reassignmentCount = (scanCase.reassignmentCount || 0) + 1;

      if (altProfile) {
        scanCase.assignedRadiologist = altProfile.user;
        scanCase.assignedAt = now;
      } else {
        scanCase.assignedRadiologist = undefined;
        scanCase.status = 'queued';
      }
      await scanCase.save();
      reassignedCount += 1;

      await ScanOpsTask.create({
        case: scanCase._id,
        taskType: 'sla_breach_reassignment',
        priority: scanCase.urgent ? 'urgent' : 'high',
        title: `Turnaround SLA auto-reassignment for ${scanCase.caseNo}`,
        details: altProfile
          ? `Reassigned to alternate verified radiologist (${altProfile.nmcRegistrationNumber}).`
          : 'Returned to urgent-first worklist; no alternate radiologist currently available.',
      });

      await recordScanAuditEvent({
        action: 'RADIOLOGIST_AUTO_REASSIGNED',
        caseId: scanCase._id,
        caseNo: scanCase.caseNo,
        actorRole: 'system',
        copyType: 'radiologist',
        reason: 'Approaching SLA deadline without report sign-off',
        metadata: {
          fromRadiologist: prevRad ? String(prevRad) : null,
          toRadiologist: altProfile ? String(altProfile.user) : null,
        },
      });
    }
  }

  return { reassignedCount };
}

export function startOejaScanLifecycleWorker() {
  const intervalMs = Number(process.env.OEJA_SCAN_WORKER_INTERVAL_MS) || 60 * 1000;
  const timer = setInterval(async () => {
    try {
      await runTurnaroundAutoReassignCheck();
      await runRadiologistCopyPurge();
      await runClinicalRetentionTransition();
    } catch (err) {
      logger.error('OejaScan lifecycle worker error', { error: err.message });
    }
  }, intervalMs);
  timer.unref();
  return timer;
}

export default {
  runRadiologistCopyPurge,
  runClinicalRetentionTransition,
  runTurnaroundAutoReassignCheck,
  startOejaScanLifecycleWorker,
};
