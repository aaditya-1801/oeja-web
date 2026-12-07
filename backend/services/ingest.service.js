/**
 * ingest.service.js
 * Steps 2 -> 3 -> 4 -> 5 -> 6 Pipeline Orchestrator:
 * - Enforces Consent-First Hard Gate (zero processing before second_opinion consent).
 * - Unpacks ZIPs safely with zip-bomb, directory-traversal, and .exe blocking.
 * - Runs Step 4 Safety: Malware/EICAR scan, DICOM validation, PCPNDT pregnancy US block,
 *   Phase 2 accepted modalities, Pre-Clean Fuzzy Identity Match (pauses on mismatch),
 *   and Bilingual Red-Flag Triage (1h Urgent queue + Call 108 + family alert).
 * - Runs Steps 5 & 6: Three Copies (Clinical, Radiologist, optional Research) + Leak Check.
 * - Auto-refunds held payment if rejected/corrupted.
 */

import path from 'path';
import crypto from 'crypto';
import AdmZip from 'adm-zip';
import storageService from './storage.service.js';
import detectorService from './detector.service.js';
import preparerService from './preparer.service.js';
import routerService from './router.service.js';
import { getActiveScanConfig, calculateCaseQuoteInr } from './scanConfig.service.js';
import { recordScanAuditEvent } from './scanAudit.service.js';
import ScanCase from '../models/ScanCase.js';
import ScanItem from '../models/ScanItem.js';
import User from '../models/User.js';
import Patient from '../models/Patient.js';
import PatientFamilyAccess from '../models/PatientFamilyAccess.js';
import Notification from '../models/Notification.js';
import Refund from '../models/Refund.js';
import LedgerEntry from '../models/LedgerEntry.js';
import ScanOpsTask from '../models/ScanOpsTask.js';
import { rejectScanPayment } from './scanPayment.service.js';

export class IngestService {
  /**
   * Build Plan Clinical Pipeline (Steps 3 -> 4 -> 5 -> 6 -> Queue for Step 8)
   */
  static async processClinicalCase(caseId, { skipIdentityPause = false, actorUser = null, actorRole = 'system' } = {}) {
    const scanCase = await ScanCase.findById(caseId);
    if (!scanCase) throw new Error(`ScanCase ${caseId} not found`);

    // GROUND RULE #1: CONSENT FIRST — Nothing is processed before second-opinion consent!
    if (!scanCase.secondOpinionConsented) {
      return {
        status: scanCase.status,
        blocked: true,
        reason: 'Waiting for required Second-Opinion DPDP consent before processing.',
      };
    }

    // Wait if centre link requires manual Ops download first
    if (scanCase.status === 'ops_download_pending') {
      return {
        status: 'ops_download_pending',
        reason: 'Awaiting Ops team download from viewer-only diagnostic centre link.',
      };
    }

    const config = await getActiveScanConfig();
    const allItems = await ScanItem.find({ case: scanCase._id });
    const primaryScanItems = allItems.filter((it) =>
      ['scan_dicom', 'film_photo'].includes(it.itemRole || 'scan_dicom')
    );

    if (primaryScanItems.length === 0) {
      await this.rejectAndAutoRefund(scanCase, 'No diagnostic scan files uploaded for clinical check.', actorUser, actorRole);
      return { status: 'rejected', error: scanCase.rejectionReason };
    }

    // Build expected patient identity snapshot for Step 4 Pre-Clean Identity Match
    const patientUser = await User.findById(scanCase.patient);
    const patientProfile = await Patient.findOne({ user: scanCase.patient });
    const expectedFullName = scanCase.actingFor?.isActingForOther
      ? scanCase.actingFor.patientName || ''
      : `${patientUser?.firstName || ''} ${patientUser?.lastName || ''}`.trim();
    const expectedSex = scanCase.actingFor?.isActingForOther
      ? scanCase.actingFor.patientGender || ''
      : patientUser?.gender || '';
    let expectedAgeYears = scanCase.actingFor?.isActingForOther
      ? Number(scanCase.actingFor.patientAge) || undefined
      : undefined;
    if (!expectedAgeYears && patientProfile?.dateOfBirth) {
      const diffMs = Date.now() - new Date(patientProfile.dateOfBirth).getTime();
      expectedAgeYears = Math.floor(diffMs / (365.25 * 24 * 60 * 60 * 1000));
    }

    const processedScanItems = [];
    let primaryExtractedIdentity = {};

    // STEP 4.1 & 4.2: Unpack ZIPs, Malware/EICAR Check, DICOM & Modality Validation, PCPNDT Block
    for (const item of allItems) {
      const buffer = await storageService.readFile(item.bucket, item.fileKey);
      const isZip =
        buffer.length >= 4 &&
        buffer[0] === 0x50 &&
        buffer[1] === 0x4b &&
        (buffer[2] === 0x03 || buffer[2] === 0x05);

      if (isZip) {
        try {
          const unzipped = await this.unpackZip(scanCase, buffer, item.originalFilename, item.itemRole || 'scan_dicom');
          processedScanItems.push(...unzipped.filter((u) => ['scan_dicom', 'film_photo'].includes(u.itemRole)));
          await ScanItem.findByIdAndDelete(item._id);
          await storageService.deleteFile(item.bucket, item.fileKey);
        } catch (zipErr) {
          await this.rejectAndAutoRefund(scanCase, zipErr.message, actorUser, actorRole);
          return { status: 'rejected', error: zipErr.message };
        }
        continue;
      }

      const detection = detectorService.detect(buffer, item.originalFilename);

      // Catch Malware (EICAR) or Forbidden .exe or PCPNDT Pregnancy Ultrasound
      if (detection.isForbidden || detection.isVirusInfected || detection.pcpndtBlocked) {
        item.safety = {
          virusScanPassed: !detection.isVirusInfected,
          virusThreatName: detection.threatName || '',
          dciodvfyStatus: 'failed',
          pcpndtBlocked: Boolean(detection.pcpndtBlocked),
          checkedAt: new Date(),
        };
        item.detectedType = 'rejected';
        await item.save();

        scanCase.safetyCheck = {
          virusScanStatus: detection.isVirusInfected ? 'infected' : 'clean',
          virusScannerEngine: 'clamav-adapter',
          dicomValid: false,
          pcpndtBlocked: Boolean(detection.pcpndtBlocked),
          detectedModality: detection.facts?.modality || '',
          detectedBodyPart: detection.facts?.bodyPart || '',
          checkedAt: new Date(),
        };

        await this.rejectAndAutoRefund(scanCase, detection.error, actorUser, actorRole);
        return {
          status: 'rejected',
          error: detection.error,
          virusInfected: Boolean(detection.isVirusInfected),
          pcpndtBlocked: Boolean(detection.pcpndtBlocked),
        };
      }

      item.sha256 = storageService.computeHash(buffer);
      item.detectedType = detection.detectedType;
      item.facts = detection.facts;
      item.safety = {
        virusScanPassed: true,
        virusThreatName: '',
        dciodvfyStatus: detection.detectedType === 'dicom' ? 'passed' : 'skipped',
        pcpndtBlocked: false,
        checkedAt: new Date(),
      };
      await item.save();

      if (['scan_dicom', 'film_photo'].includes(item.itemRole || 'scan_dicom')) {
        // Validate accepted formats: DICOM or X-Ray Film Photo (with warning)
        if (item.itemRole === 'film_photo') {
          if (detection.detectedType !== 'image') {
            const msg = 'Film photo upload must be a valid JPEG or PNG image of an X-Ray film.';
            await this.rejectAndAutoRefund(scanCase, msg, actorUser, actorRole);
            return { status: 'rejected', error: msg };
          }
          item.facts = {
            ...(item.facts || {}),
            modality: 'CR',
            bodyPart: item.facts?.bodyPart === 'UNSPECIFIED' ? 'CHEST' : item.facts?.bodyPart || 'CHEST',
          };
          await item.save();
        } else if (detection.detectedType !== 'dicom') {
          const msg = `Non-DICOM file '${item.originalFilename}' (${detection.detectedType}) rejected. Please upload DICOM (.dcm / .zip / CD folder) or select the X-Ray Film Photo option.`;
          await this.rejectAndAutoRefund(scanCase, msg, actorUser, actorRole);
          return { status: 'rejected', error: msg };
        }

        // Phase 2 accepted modality gate
        const modality = String(item.facts?.modality || '').toUpperCase();
        const accepted = config.acceptedModalities || ['CR', 'DX', 'CT', 'MR'];
        if (!accepted.includes(modality)) {
          const msg = `Modality '${modality}' is not currently accepted in Phase 2 (accepted: ${accepted.join(', ')}).`;
          await this.rejectAndAutoRefund(scanCase, msg, actorUser, actorRole);
          return { status: 'rejected', error: msg };
        }

        if (detection.extractedIdentity?.patientName || detection.extractedIdentity?.sex) {
          primaryExtractedIdentity = detection.extractedIdentity;
        }
        processedScanItems.push(item);
      }
    }

    if (processedScanItems.length === 0) {
      await this.rejectAndAutoRefund(scanCase, 'No valid DICOM or X-Ray film files found after extraction.', actorUser, actorRole);
      return { status: 'rejected', error: scanCase.rejectionReason };
    }

    const primaryModality = processedScanItems[0].facts?.modality || 'CR';
    const primaryBodyPart = processedScanItems[0].facts?.bodyPart || 'CHEST';

    scanCase.safetyCheck = {
      virusScanStatus: 'clean',
      virusScannerEngine: 'clamav-adapter',
      dicomValid: true,
      pcpndtBlocked: false,
      detectedModality: primaryModality,
      detectedBodyPart: primaryBodyPart,
      checkedAt: new Date(),
    };

    // STEP 4.3: Pre-Clean Fuzzy Identity Match (BEFORE de-identification!)
    const alreadyConfirmed =
      skipIdentityPause || scanCase.identityCheck?.status === 'confirmed_by_patient';

    if (!alreadyConfirmed) {
      const matchRes = detectorService.matchPatientIdentity({
        extractedIdentity: primaryExtractedIdentity,
        expectedProfile: {
          fullName: expectedFullName,
          sex: expectedSex,
          ageYears: expectedAgeYears,
        },
      });

      scanCase.identityCheck = {
        status: matchRes.status,
        score: matchRes.score,
        extractedName: primaryExtractedIdentity.patientName || '',
        extractedAge: primaryExtractedIdentity.ageYears ? `${primaryExtractedIdentity.ageYears}` : '',
        extractedSex: primaryExtractedIdentity.sex || '',
        mismatchReasons: matchRes.mismatchReasons,
      };

      if (matchRes.status === 'mismatch_paused') {
        scanCase.status = 'mismatch_paused';
        await scanCase.save();

        await ScanOpsTask.create({
          case: scanCase._id,
          taskType: 'identity_mismatch_followup',
          priority: 'high',
          title: `Identity mismatch paused on ${scanCase.caseNo}`,
          details: matchRes.mismatchReasons.join('; '),
        });

        await recordScanAuditEvent({
          action: 'IDENTITY_MISMATCH_PAUSED',
          caseId: scanCase._id,
          caseNo: scanCase.caseNo,
          actorUser,
          actorRole,
          copyType: 'clinical',
          reason: matchRes.mismatchReasons.join('; '),
          metadata: { score: matchRes.score },
        });

        return {
          status: 'mismatch_paused',
          identityCheck: scanCase.identityCheck,
        };
      }
    }

    // STEP 4.4: Red-Flag Triage (English + Hindi) -> URGENT 1-hour queue + Call 108 + Alert Family
    const redFlagResult = detectorService.evaluateRedFlags(
      [
        scanCase.reason,
        scanCase.intakeAnswers?.q1Symptoms,
        scanCase.intakeAnswers?.q2History,
        scanCase.intakeAnswers?.q3Question,
      ],
      config.redFlagKeywords
    );

    if (redFlagResult.triggered) {
      scanCase.urgent = true;
      scanCase.turnaroundTier = 'urgent_1h';
      scanCase.redFlagTriage = {
        triggered: true,
        matchedKeywords: redFlagResult.matchedKeywords,
        call108Shown: true,
        familyAlertedAt: new Date(),
        evaluatedAt: new Date(),
      };

      // Alert linked family members (zero medical details in push/SMS alert!)
      try {
        if (patientProfile) {
          const familyLinks = await PatientFamilyAccess.find({
            patient: patientProfile._id,
            revokedAt: null,
          });
          for (const link of familyLinks) {
            await Notification.create({
              user: link.familyUser,
              message: `Urgent attention recommended for OejaScan case ${scanCase.caseNo}. Please check on your family member and call 108 if symptoms are severe.`,
              isRead: false,
            });
          }
        }
      } catch {
        // Non-blocking family notification failure
      }
    } else {
      scanCase.redFlagTriage = {
        ...(scanCase.redFlagTriage || {}),
        triggered: false,
        matchedKeywords: [],
        evaluatedAt: new Date(),
      };
      if (scanCase.turnaroundTier === 'urgent_1h') {
        scanCase.urgent = true;
      }
    }

    // Update quote/SLA based on detected modality & turnaround
    const quote = calculateCaseQuoteInr({
      modality: primaryModality,
      turnaroundTier: scanCase.turnaroundTier,
      includePaidVault: Boolean(scanCase.paidVaultConsented),
      config,
    });
    scanCase.quote = {
      ...quote,
      serviceName: `${primaryModality} (${primaryBodyPart}) Second Opinion`,
      serviceCode: `second-opinion-${primaryModality.toLowerCase()}`,
      priceItemCode: `SCAN_${primaryModality}`,
      expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
    };
    scanCase.dueAt = new Date(Date.now() + quote.slaMinutes * 60 * 1000);
    scanCase.status = 'checked';
    await scanCase.save();

    await recordScanAuditEvent({
      action: 'SAFETY_AND_IDENTITY_CHECK_PASSED',
      caseId: scanCase._id,
      caseNo: scanCase.caseNo,
      actorUser,
      actorRole,
      copyType: 'clinical',
      reason: 'Virus scan, DICOM check, PCPNDT check, identity check, and red-flag triage completed.',
      metadata: {
        modality: primaryModality,
        bodyPart: primaryBodyPart,
        urgent: scanCase.urgent,
        redFlagKeywords: redFlagResult.matchedKeywords,
      },
    });

    // STEPS 5 & 6: Create 3 isolated copies, clean per PS3.15 Annex E, and run automated leak check
    const prepResult = await preparerService.prepareThreeCopies({
      scanCase,
      items: allItems,
      clinicalIdentitySnapshot: {
        fullName: expectedFullName,
        patientNameFromDicom: primaryExtractedIdentity.patientName || '',
        ageYears: expectedAgeYears || primaryExtractedIdentity.ageYears,
        sex: expectedSex || primaryExtractedIdentity.sex || '',
        phone: patientUser?.phone || '',
        phoneMasked: patientUser?.phone ? `******${String(patientUser.phone).slice(-4)}` : '',
        abhaAddress: scanCase.abhaLink?.abhaAddress || patientProfile?.abhaAddress || '',
        abhaNumber: scanCase.abhaLink?.abhaNumber || patientProfile?.abhaNumber || '',
      },
      actorUser,
      actorRole,
    });

    // STEP 8 Entry: Queue for Blind Radiologist Read
    scanCase.status = 'queued';
    scanCase.centreComparisonStatus = scanCase.hasCentreReport ? 'locked_blind_read' : 'not_applicable';
    await scanCase.save();

    return {
      status: 'queued',
      case: scanCase,
      oejaCode: prepResult.oejaCode,
      researchCode: prepResult.researchCode,
      urgent: scanCase.urgent,
      redFlagTriggered: redFlagResult.triggered,
    };
  }

  static async rejectAndAutoRefund(scanCase, reason, actorUser = null, actorRole = 'system') {
    scanCase.status = 'rejected';
    scanCase.rejectionReason = reason;

    if (scanCase.paymentHold?.provider === 'razorpay') await rejectScanPayment(scanCase);
    // Legacy holds are local accounting records and never enter the provider lifecycle.
    if (scanCase.paymentHold?.provider !== 'razorpay' && (
      scanCase.paymentHold?.status === 'authorized_hold' ||
      scanCase.paymentHold?.status === 'captured'
    )) {
      const amount = scanCase.paymentHold.amountInr || scanCase.quote?.price || 0;
      scanCase.paymentHold.status = 'refunded';
      scanCase.paymentHold.refundedAt = new Date();
      scanCase.paymentHold.refundReason = reason;
      scanCase.refunded = true;
      scanCase.status = 'refunded';

      if (amount > 0) {
        const refund = new Refund({
          case: scanCase._id,
          payment: scanCase.paymentId,
          amount,
          currency: 'INR',
          reason: `Auto-refund: ${reason}`,
          status: 'processed',
          gatewayRefundId: `rfnd_${crypto.randomBytes(8).toString('hex')}`,
        });
        await refund.save();

        const txId = `TX-REV-${Date.now()}`;
        await LedgerEntry.create([
          {
            transactionId: txId,
            case: scanCase._id,
            type: 'debit',
            category: 'refund_issued',
            account: 'revenue_scan',
            amount,
            currency: 'INR',
            notes: `Auto refund for rejected case ${scanCase.caseNo}: ${reason}`,
          },
          {
            transactionId: txId,
            case: scanCase._id,
            type: 'credit',
            category: 'refund_issued',
            account: 'cash_clearing',
            amount,
            currency: 'INR',
            notes: `Auto refund payout for case ${scanCase.caseNo}`,
          },
        ]);
      }
    }

    await scanCase.save();

    await recordScanAuditEvent({
      action: 'SCAN_CASE_REJECTED',
      caseId: scanCase._id,
      caseNo: scanCase.caseNo,
      actorUser,
      actorRole,
      copyType: 'clinical',
      reason,
      metadata: { autoRefunded: scanCase.refunded },
    });
  }

  /**
   * Legacy processCase retained for backward compatibility with existing AI-routing tests.
   */
  static async processCase(caseId) {
    const scanCase = await ScanCase.findById(caseId);
    if (!scanCase) throw new Error(`ScanCase ${caseId} not found`);

    // If case uses new Build Plan flow, delegate to processClinicalCase
    if (scanCase.secondOpinionConsented) {
      return this.processClinicalCase(caseId);
    }

    scanCase.status = 'uploaded';
    await scanCase.save();

    const items = await ScanItem.find({ case: scanCase._id });
    if (!items || items.length === 0) {
      scanCase.status = 'rejected';
      scanCase.rejectionReason = 'No files received for ingestion';
      await scanCase.save();
      return { status: 'rejected', error: scanCase.rejectionReason };
    }

    const processedItems = [];
    for (const item of items) {
      const buffer = await storageService.readFile(item.bucket, item.fileKey);
      const isZip =
        buffer.length >= 4 &&
        buffer[0] === 0x50 &&
        buffer[1] === 0x4b &&
        (buffer[2] === 0x03 || buffer[2] === 0x05);

      if (isZip) {
        const unzippedItems = await this.unpackZip(scanCase, buffer, item.originalFilename);
        processedItems.push(...unzippedItems);
        await ScanItem.findByIdAndDelete(item._id);
        await storageService.deleteFile(item.bucket, item.fileKey);
      } else {
        const sha256 = storageService.computeHash(buffer);
        const detection = detectorService.detect(buffer, item.originalFilename);

        if (detection.isForbidden) {
          scanCase.status = 'rejected';
          scanCase.rejectionReason = detection.error;
          await scanCase.save();
          return { status: 'rejected', error: detection.error };
        }

        item.sha256 = sha256;
        item.detectedType = detection.detectedType;
        item.facts = detection.facts;
        await item.save();
        processedItems.push(item);
      }
    }

    scanCase.status = 'detected';
    await scanCase.save();
    return routerService.routeCase(scanCase, processedItems);
  }

  static async unpackZip(scanCase, zipBuffer, zipFilename, itemRole = 'scan_dicom') {
    const zip = new AdmZip(zipBuffer);
    const zipEntries = zip.getEntries();

    const MAX_ENTRIES = 500;
    const MAX_TOTAL_UNCOMPRESSED_BYTES = 550 * 1024 * 1024; // Supports 500MB MRI archives

    if (zipEntries.length > MAX_ENTRIES) {
      throw new Error(`Zip-bomb protection: archive contains ${zipEntries.length} entries (maximum allowed: ${MAX_ENTRIES})`);
    }

    let totalBytes = 0;
    const newItems = [];

    for (const entry of zipEntries) {
      if (entry.isDirectory) continue;

      const entryName = entry.entryName;
      if (entryName.includes('..') || path.isAbsolute(entryName)) {
        throw new Error(`Directory traversal protection triggered by zip entry: ${entryName}`);
      }

      totalBytes += entry.header.size;
      if (totalBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) {
        throw new Error('Zip-bomb protection: uncompressed size exceeded 550MB limit');
      }

      const fileBuffer = entry.getData();
      const sha256 = storageService.computeHash(fileBuffer);
      const detection = detectorService.detect(fileBuffer, entryName);

      if (detection.isForbidden || detection.isVirusInfected || detection.pcpndtBlocked) {
        throw new Error(`Rejected file inside archive '${entryName}': ${detection.error}`);
      }

      const fileKey = `cases/${scanCase.caseNo}/original/${Date.now()}-${path.basename(entryName)}`;
      await storageService.saveFile(storageService.buckets.CLINICAL, fileKey, fileBuffer);

      const newItem = new ScanItem({
        case: scanCase._id,
        itemRole,
        fileKey,
        bucket: storageService.buckets.CLINICAL,
        originalFilename: path.basename(entryName),
        sizeBytes: fileBuffer.length,
        sha256,
        detectedType: detection.detectedType,
        facts: detection.facts,
        clinicalCopy: {
          bucket: storageService.buckets.CLINICAL,
          fileKey,
          sha256,
          region: storageService.primaryRegion,
          storedAt: new Date(),
        },
      });
      await newItem.save();
      newItems.push(newItem);
    }

    return newItems;
  }
}

export default IngestService;
