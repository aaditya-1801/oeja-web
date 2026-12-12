/**
 * scan.controller.js
 * Patient & Linked Family controller implementing Build Plan Steps 1, 2, 3, 4, 10, 11.
 */

import path from 'path';
import crypto from 'crypto';
import ScanCase from '../models/ScanCase.js';
import ScanItem from '../models/ScanItem.js';
import ScanIdentityVault from '../models/ScanIdentityVault.js';
import RadiologyReport from '../models/RadiologyReport.js';
import MedicalRecord from '../models/MedicalRecord.js';
import Patient from '../models/Patient.js';
import PatientFamilyAccess from '../models/PatientFamilyAccess.js';
import CareContext from '../models/CareContext.js';
import Consent from '../models/Consent.js';
import ScanOpsTask from '../models/ScanOpsTask.js';
import ScanComplaint from '../models/ScanComplaint.js';
import ScanResearchWithdrawal from '../models/ScanResearchWithdrawal.js';
import AuditLog from '../models/AuditLog.js';
import storageService from '../services/storage.service.js';
import queueService from '../services/queue.service.js';
import detectorService from '../services/detector.service.js';
import ingestService from '../services/ingest.service.js';
import pdfReportService from '../services/pdfReport.service.js';
import { getActiveScanConfig, ensureConsentPolicies, calculateCaseQuoteInr } from '../services/scanConfig.service.js';
import {
  recordCaseConsents,
  withdrawResearchConsent,
  revokeAbhaConsent,
} from '../services/scanConsent.service.js';
import { verifyAbhaM1 } from '../services/scanAbha.service.js';
import { renderScanCheckout, scanCheckoutFromTicket, scanPaymentAvailable, scanPaymentStatus, startScanPayment, verifyScanPayment } from '../services/scanPayment.service.js';
import { recordScanAuditEvent } from '../services/scanAudit.service.js';
import { OEJA_SCAN_ELEVEN_STEPS, OEJA_SCAN_COMPARISON_META } from '../constants/oejaScan.js';

/**
 * Helper: verify if req.user is allowed to view/act on a scanCase (owner, permitted family, or staff).
 * Researchers are STRICTLY blocked from clinical cases.
 */
async function checkCaseAccess(scanCase, user, requiredFamilyPerm = 'canTrack') {
  if (!user) return { allowed: false, actorRole: 'anonymous' };
  if (user.role === 'Researcher') {
    return { allowed: false, actorRole: 'Researcher', reason: 'Researchers cannot access clinical cases.' };
  }
  if (scanCase.patient.toString() === user._id.toString()) {
    return { allowed: true, actorRole: 'Patient', isOwner: true };
  }
  if (['Admin', 'Doctor'].includes(user.role)) {
    return { allowed: true, actorRole: user.role, isStaff: true };
  }
  // Check PatientFamilyAccess permission for linked family member
  const patientProfile = scanCase.patientProfile
    ? await Patient.findById(scanCase.patientProfile)
    : await Patient.findOne({ user: scanCase.patient });

  if (patientProfile) {
    const familyAccess = await PatientFamilyAccess.findOne({
      patient: patientProfile._id,
      familyUser: user._id,
      revokedAt: null,
    });
    if (familyAccess && familyAccess[requiredFamilyPerm]) {
      return { allowed: true, actorRole: 'Family', isFamily: true, familyAccess };
    }
  }
  return { allowed: false, actorRole: user.role, reason: 'No family or ownership permission for this case.' };
}

/**
 * GET /api/scan/bootstrap
 * Returns active ScanConfig, bilingual versioned DPDP consent policies,
 * and linked family members who granted 'canBook' permission.
 */
export const getIntakeBootstrap = async (req, res) => {
  try {
    const config = await getActiveScanConfig();
    const policies = await ensureConsentPolicies();

    let bookableFamily = [];
    if (req.user && req.user.role === 'Patient') {
      const links = await PatientFamilyAccess.find({
        familyUser: req.user._id,
        canBook: true,
        revokedAt: null,
      })
        .populate('ownerUser', 'firstName lastName gender phone')
        .populate('patient', 'dateOfBirth abhaAddress abhaNumber');

      bookableFamily = links.map((l) => ({
        accessId: l._id,
        patientProfileId: l.patient?._id,
        ownerUserId: l.ownerUser?._id,
        fullName: `${l.ownerUser?.firstName || ''} ${l.ownerUser?.lastName || ''}`.trim(),
        gender: l.ownerUser?.gender || '',
        canTrack: l.canTrack,
      }));
    }

    res.json({
      success: true,
      config,
      paymentAvailable: scanPaymentAvailable(),
      policies,
      steps: OEJA_SCAN_ELEVEN_STEPS,
      comparisonMeta: OEJA_SCAN_COMPARISON_META,
      bookableFamily,
      residency: storageService.getResidencyProof(),
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * POST /api/scan/cases
 * Step 1: Create case (self or linked family with 'canBook'), 3 intake questions,
 * turnaround tier (24h/1h), optional ABHA M1 verification, and optional Razorpay hold.
 */
function creationResponse(scanCase) {
  return { success: true, case: scanCase, paymentHoldOrder: null,
    redFlagAlert: scanCase.redFlagTriage?.triggered ? {
      urgent: true, call108: true,
      messageEn: 'If this is an emergency, call 108 immediately. The case was moved to the urgent review tier.',
      messageHi: 'आपात स्थिति में तुरंत 108 पर कॉल करें। इस केस को तत्काल समीक्षा में भेजा गया है।',
    } : null,
  };
}

export const createCase = async (req, res) => {
  let requestId;
  try {
    if (req.user.role === 'Researcher') {
      return res.status(403).json({ message: 'Researchers cannot create clinical scan cases.' });
    }

    const {
      reason,
      intakeAnswers,
      actingFor,
      familyAccessId,
      turnaroundTier = 'normal_24h',
      uploadChannel = 'phone_file',
      expectedModality = 'CR',
      abhaAddress,
      abhaNumber,
      filmPhotoWarningAccepted = false,
      consents,
      language = 'en',
      clientRequestId,
      paidVaultRequested = false,
    } = req.body;

    if (clientRequestId !== undefined) {
      if (typeof clientRequestId !== 'string' || !/^[a-z0-9-]{15,80}$/.test(clientRequestId)) {
        return res.status(400).json({ message: 'Invalid scan request reference.' });
      }
      requestId = clientRequestId;
      if (req.user.role !== 'Patient') return res.status(403).json({ message: 'OejaScan intake requires a patient account.' });
      await ScanCase.init();
      const previous = await ScanCase.findOne({ bookedBy: req.user._id, clientRequestId: requestId });
      if (previous) return res.json(creationResponse(previous));
    }

    let targetPatientUserId = req.user._id;
    let targetPatientProfile = await Patient.findOne({ user: req.user._id });
    let resolvedFamilyAccess = null;

    // Verify linked family permission ('canBook') when booking for a linked Oeja member
    if (familyAccessId) {
      const access = await PatientFamilyAccess.findOne({
        _id: familyAccessId,
        familyUser: req.user._id,
        canBook: true,
        revokedAt: null,
      });
      if (!access) {
        return res.status(403).json({
          message: "You do not have 'can book for me' permission for this linked family member.",
        });
      }
      targetPatientUserId = access.ownerUser;
      targetPatientProfile = await Patient.findById(access.patient);
      resolvedFamilyAccess = access;
    }

    // Optional ABHA M1 verification (never blocks service if omitted!)
    const abhaCheck = verifyAbhaM1({ abhaAddress, abhaNumber });

    if (requestId && !targetPatientProfile) return res.status(403).json({ message: 'The patient profile is unavailable.' });
    let identity = actingFor;
    if (resolvedFamilyAccess) {
      const owner = await User.findById(targetPatientUserId).select('firstName lastName gender');
      const dob = targetPatientProfile?.dateOfBirth;
      const age = dob ? Math.max(0, Math.floor((Date.now() - dob.getTime()) / (365.25 * 86400000))) : undefined;
      identity = {
        isActingForOther: true, relationship: 'family',
        patientName: [owner?.firstName, owner?.lastName].filter(Boolean).join(' '),
        patientGender: owner?.gender || '', patientAge: age, isMinor: age !== undefined && age < 18,
      };
    }
    const config = await getActiveScanConfig();
    if (requestId && !config.acceptedModalities.includes(expectedModality)) {
      return res.status(400).json({ message: 'That imaging modality is unavailable.' });
    }
    const verifiedPayment = scanPaymentAvailable();
    const caseNo = await ScanCase.generateCaseNo();
    const normalizedTier = turnaroundTier === 'urgent_1h' ? 'urgent_1h' : 'normal_24h';

    // Pre-screen red-flag keywords immediately so UI can display "Call 108" warning right away
    const redFlagPrecheck = detectorService.evaluateRedFlags(
      [
        reason,
        intakeAnswers?.q1Symptoms,
        intakeAnswers?.q2History,
        intakeAnswers?.q3Question,
      ],
      config.redFlagKeywords
    );

    const effectiveTier = redFlagPrecheck.triggered ? 'urgent_1h' : normalizedTier;
    const includePaidVault = verifiedPayment && Boolean(paidVaultRequested || consents?.paid_vault);
    const quote = calculateCaseQuoteInr({
      modality: expectedModality,
      turnaroundTier: effectiveTier,
      includePaidVault,
      config,
    });

    const isLegacyPayload = Boolean(consents && consents.scan_review !== undefined && consents.second_opinion === undefined);

    const scanCase = new ScanCase({
      caseNo,
      clientRequestId: requestId,
      expectedModality,
      patient: targetPatientUserId,
      patientProfile: targetPatientProfile?._id,
      bookedBy: req.user._id,
      familyAccessId: resolvedFamilyAccess?._id,
      actingFor: identity || { isActingForOther: false, relationship: 'self' },
      reason: reason || intakeAnswers?.q1Symptoms || '',
      intakeAnswers: {
        q1Symptoms: intakeAnswers?.q1Symptoms || reason || '',
        q2History: intakeAnswers?.q2History || '',
        q3Question: intakeAnswers?.q3Question || '',
        language: language === 'hi' ? 'hi' : 'en',
      },
      uploadChannel,
      filmPhotoWarningAccepted: Boolean(filmPhotoWarningAccepted),
      turnaroundTier: effectiveTier,
      urgent: effectiveTier === 'urgent_1h' || redFlagPrecheck.triggered,
      redFlagTriage: {
        triggered: redFlagPrecheck.triggered,
        matchedKeywords: redFlagPrecheck.matchedKeywords,
        call108Shown: redFlagPrecheck.triggered,
        evaluatedAt: new Date(),
      },
      status: isLegacyPayload ? 'created' : 'started',
      dueAt: new Date(Date.now() + quote.slaMinutes * 60 * 1000),
      abhaLink: abhaCheck.provided
        ? {
            abhaAddress: abhaCheck.abhaAddress,
            abhaNumber: abhaCheck.abhaNumber,
            verifiedM1: abhaCheck.verified,
            linkedM2: false,
          }
        : undefined,
      // Payment hold created in Step 1 (captured on delivery, auto-refunded on failure/rejection)
      paymentHold: {
        status: verifiedPayment ? 'order_created' : 'none',
        provider: verifiedPayment ? 'razorpay' : undefined,
        amountInr: quote.price,
        currency: 'INR',
      },
      ...(isLegacyPayload ? {} : { quote }),
    });

    // Preserve legacy consent flow when called with legacy { scan_review: true } payload
    if (isLegacyPayload) {
      const consentRefs = [];
      for (const [consentType, agreed] of Object.entries(consents)) {
        if (agreed) {
          consentRefs.push({
            consentType,
            agreed: true,
            consentedAt: new Date(),
            ipAddress: req.ip,
          });
          await Consent.create({
            patient: targetPatientUserId,
            case: scanCase._id,
            purpose: consentType,
            granted: true,
            ipAddress: req.ip,
            userAgent: req.headers['user-agent'] || '',
            givenBy: req.user._id,
          });
        }
      }
      scanCase.consentRefs = consentRefs;
    }

    await scanCase.save();

    // If Build Plan consents were explicitly submitted with createCase, validate & record them
    if (!isLegacyPayload && consents && typeof consents === 'object' && Object.keys(consents).length > 0) {
      await recordCaseConsents({
        scanCase,
        consentsInput: consents,
        language,
        actorUserId: req.user._id,
        actorRole: req.user.role,
        givenByRelationship: identity?.relationship || 'self',
        isMinorOrManaged: Boolean(identity?.isMinor),
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'] || '',
      });
    }

    await AuditLog.create({
      action: 'SCAN_CASE_CREATED',
      performedBy: req.user._id,
      details: `Scan case ${caseNo} started. Tier: ${effectiveTier}. RedFlag: ${redFlagPrecheck.triggered}.`,
    });

    await recordScanAuditEvent({
      action: 'SCAN_CASE_STARTED',
      caseId: scanCase._id,
      caseNo: scanCase.caseNo,
      actorUser: req.user._id,
      actorRole: req.user.role,
      copyType: 'clinical',
      reason: 'Patient/family started OejaScan case',
      ipAddress: req.ip,
      device: req.headers['user-agent'] || '',
      metadata: { turnaroundTier: effectiveTier, redFlagTriggered: redFlagPrecheck.triggered },
    });

    res.status(201).json(creationResponse(scanCase));
  } catch (err) {
    if (err.code === 11000 && requestId) {
      const previous = await ScanCase.findOne({ bookedBy: req.user._id, clientRequestId: requestId });
      if (previous) return res.json(creationResponse(previous));
    }
    res.status(err.statusCode || 500).json({ message: err.statusCode ? err.message : 'Could not create the scan case.' });
  }
};

/**
 * POST /api/scan/cases/:id/payment-hold
 * Step 1: Authorize Razorpay hold (captured only upon Step 10 delivery; auto-refunded on reject/fail).
 */
export const authorizePaymentHold = async (req, res) => {
  try {
    const scanCase = await ScanCase.findById(req.params.id);
    if (!scanCase) return res.status(404).json({ message: 'Scan case not found' });
    const access = await checkCaseAccess(scanCase, req.user, 'canBook');
    if (!access.allowed) return res.status(403).json({ message: 'Access denied' });
    const result = req.method === 'GET' ? await scanPaymentStatus(scanCase)
      : req.body?.action === 'start' ? await startScanPayment(scanCase) : await verifyScanPayment(scanCase, req.body);
    res.set('Cache-Control', 'no-store').json(result);
  } catch (err) {
    res.status(err.statusCode || 502).json({ message: err.statusCode ? err.message : 'Payment could not be verified. Refresh the case before retrying.' });
  }
};

export const scanCheckout = async (req, res) => {
  res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  try {
    const scanCase = await scanCheckoutFromTicket(req.params, req.method === 'POST');
    if (!scanCase) return res.status(404).type('text').send('Checkout link expired. Return to OejaScan.');
    if (req.method === 'POST') return res.json(await verifyScanPayment(scanCase, req.body));
    const nonce = crypto.randomBytes(16).toString('base64');
    res.set('Content-Security-Policy', `default-src 'none'; script-src 'nonce-${nonce}' https://checkout.razorpay.com; frame-src https://*.razorpay.com; connect-src 'self' https://*.razorpay.com; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'`);
    return res.type('html').send(renderScanCheckout(scanCase, nonce));
  } catch (err) {
    return res.status(err.statusCode || 502).type('text').send('Return to OejaScan to check payment.');
  }
};

/**
 * POST /api/scan/cases/:id/upload
 * Step 2: Upload scan files (.dcm/.zip/CD folder), X-ray film photo (with warning),
 * centre report (PDF/photo), or supporting patient documents (prescription/referral/old reports).
 * Lands in encrypted Clinical bucket (Copy 1). NOTHING is processed before Step 3 Consent!
 */
export const uploadCaseFiles = async (req, res) => {
  try {
    const { id } = req.params;
    const scanCase = await ScanCase.findById(id);
    if (!scanCase) return res.status(404).json({ message: 'Scan case not found' });

    const access = await checkCaseAccess(scanCase, req.user, 'canBook');
    if (!access.allowed) return res.status(403).json({ message: access.reason || 'Access denied' });

    const files = req.files || (req.file ? [req.file] : []);
    if (files.length === 0) {
      return res.status(400).json({ message: 'No files provided for upload' });
    }

    const itemRole = req.body?.itemRole || 'scan_dicom';
    const uploadChannel = req.body?.uploadChannel || scanCase.uploadChannel || 'phone_file';
    const retryableUpload = req.body?.idempotentUpload === 'true';
    if (retryableUpload && !['started', 'created', 'uploading', 'uploaded', 'consented', 'ops_download_pending', 'needs_more', 'prep_failed'].includes(scanCase.status)) {
      return res.status(409).json({ message: 'This case is not accepting files.' });
    }
    if (!['scan_dicom', 'centre_report', 'patient_document', 'film_photo'].includes(itemRole)) {
      return res.status(400).json({ message: 'Invalid scan file role.' });
    }

    if (itemRole === 'film_photo' && !req.body?.filmPhotoWarningAccepted && !scanCase.filmPhotoWarningAccepted) {
      return res.status(400).json({
        message:
          'Film photos are permitted for X-Rays only and require acknowledging the image-quality limitation warning.',
      });
    }

    // Immediate block on forbidden executables (.exe CD viewers!) at upload boundary
    for (const f of files) {
      const forbidden = detectorService.isForbiddenExecutable(f.buffer, f.originalname);
      if (forbidden) {
        await recordScanAuditEvent({
          action: 'UPLOAD_EXECUTABLE_BLOCKED',
          caseId: scanCase._id,
          caseNo: scanCase.caseNo,
          actorUser: req.user._id,
          actorRole: access.actorRole,
          copyType: 'clinical',
          reason: `Blocked forbidden executable upload: ${f.originalname} (${forbidden})`,
          ipAddress: req.ip,
        });
        return res.status(400).json({
          message: `Blocked '${f.originalname}': ${forbidden}. Never upload or run a CD's .exe viewer.`,
        });
      }
    }

    const savedItems = [];
    let newItemCount = 0;
    const packageHash = crypto.createHash('sha256');

    for (const f of files) {
      const buffer = f.buffer;
      const sha256 = storageService.computeHash(buffer);
      packageHash.update(sha256);

      const stableId = retryableUpload
        ? crypto.createHash('sha256').update(`${scanCase._id}:${itemRole}:${sha256}`).digest('hex').slice(0, 24)
        : null;
      if (stableId) {
        const prior = await ScanItem.findById(stableId);
        if (prior) { savedItems.push(prior); continue; }
      }
      const fileKey = `cases/${scanCase.caseNo}/${itemRole}/${stableId || Date.now()}-${path.basename(f.originalname)}`;
      await storageService.saveFile(storageService.buckets.CLINICAL, fileKey, buffer);

      // Lightweight non-processing type sniff for UI feedback only
      const sniff = detectorService.detect(buffer, f.originalname);

      const item = new ScanItem({
        ...(stableId ? { _id: stableId } : {}),
        case: scanCase._id,
        itemRole,
        fileKey,
        bucket: storageService.buckets.CLINICAL,
        originalFilename: f.originalname,
        mimeType: f.mimetype,
        sizeBytes: buffer.length,
        sha256,
        detectedType: sniff.detectedType === 'rejected' ? 'other' : sniff.detectedType,
        facts: sniff.facts || {},
        clinicalCopy: {
          bucket: storageService.buckets.CLINICAL,
          fileKey,
          sha256,
          region: storageService.primaryRegion,
          storedAt: new Date(),
        },
      });
      try {
        await item.save();
        newItemCount += 1;
        savedItems.push(item);
      } catch (err) {
        if (!stableId || err.code !== 11000) throw err;
        const prior = await ScanItem.findById(stableId);
        if (prior) savedItems.push(prior);
        else throw err;
      }
    }

    scanCase.uploadChannel = uploadChannel;
    scanCase.uploadPackageChecksum = packageHash.digest('hex');
    if (itemRole === 'centre_report') {
      scanCase.hasCentreReport = true;
      scanCase.centreComparisonStatus = 'locked_blind_read';
    }
    if (itemRole === 'film_photo') {
      scanCase.filmPhotoWarningAccepted = true;
    }
    if (['started', 'created', 'uploading', 'ops_download_pending'].includes(scanCase.status)) {
      scanCase.status = 'uploaded';
    }
    await scanCase.save();

    await recordScanAuditEvent({
      action: 'FILES_UPLOADED_TO_CLINICAL_COPY',
      caseId: scanCase._id,
      caseNo: scanCase.caseNo,
      actorUser: req.user._id,
      actorRole: access.actorRole,
      copyType: 'clinical',
      reason: `${savedItems.length} file(s) uploaded as ${itemRole} via ${uploadChannel}`,
      ipAddress: req.ip,
      metadata: {
        itemRole,
        uploadChannel,
        count: savedItems.length,
        packageChecksum: scanCase.uploadPackageChecksum,
      },
    });

    // ONLY process if Step 3 Second-Opinion Consent has ALREADY been granted!
    let pipelineResult = null;
    if (newItemCount && scanCase.secondOpinionConsented && ['scan_dicom', 'film_photo'].includes(itemRole)) {
      pipelineResult = await ingestService.processClinicalCase(scanCase._id, {
        actorUser: req.user._id,
        actorRole: access.actorRole,
      });
    }

    res.json({
      success: true,
      message: scanCase.secondOpinionConsented
        ? `${savedItems.length} file(s) stored in encrypted India Clinical bucket and clinical safety checks triggered.`
        : `${savedItems.length} file(s) stored in encrypted India Clinical bucket. Processing is paused until Step 3 DPDP consent is granted.`,
      case: await ScanCase.findById(scanCase._id),
      items: savedItems,
      pipelineResult,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * POST /api/scan/cases/:id/centre-link
 * Step 2: Patient submits diagnostic centre link.
 * Viewer-only links automatically create an Ops task for manual DICOM download.
 */
export const submitCentreLink = async (req, res) => {
  try {
    const { id } = req.params;
    const { url, centreName = '' } = req.body;
    if (!url || !/^https?:\/\//i.test(String(url).trim())) {
      return res.status(400).json({ message: 'Provide a valid http/https diagnostic centre link.' });
    }

    const scanCase = await ScanCase.findById(id);
    if (!scanCase) return res.status(404).json({ message: 'Scan case not found' });

    const access = await checkCaseAccess(scanCase, req.user, 'canBook');
    if (!access.allowed) return res.status(403).json({ message: access.reason || 'Access denied' });

    const cleanUrl = String(url).trim();
    const isDirectArchive = /\.(dcm|zip)(\?|$)/i.test(cleanUrl);

    const opsTask = await ScanOpsTask.create({
      case: scanCase._id,
      taskType: 'centre_link_manual_download',
      priority: scanCase.urgent ? 'urgent' : 'high',
      title: isDirectArchive
        ? `Verify downloaded DICOM from centre link (${scanCase.caseNo})`
        : `Viewer-only centre link requires Ops DICOM retrieval (${scanCase.caseNo})`,
      details: `Centre: ${centreName || 'Unspecified'}. Link: ${cleanUrl}`,
      sourceUrl: cleanUrl,
    });

    scanCase.uploadChannel = 'centre_link';
    scanCase.centreLink = {
      url: cleanUrl,
      centreName,
      linkType: isDirectArchive ? 'direct_dicom' : 'viewer_only_ops_task',
      opsTaskId: opsTask._id,
    };
    scanCase.status = 'ops_download_pending';
    await scanCase.save();

    await recordScanAuditEvent({
      action: 'CENTRE_LINK_SUBMITTED',
      caseId: scanCase._id,
      caseNo: scanCase.caseNo,
      actorUser: req.user._id,
      actorRole: access.actorRole,
      copyType: 'clinical',
      reason: 'Diagnostic centre link logged; Ops retrieval task created.',
      ipAddress: req.ip,
      metadata: { centreName, linkType: scanCase.centreLink.linkType, opsTaskId: opsTask._id },
    });

    res.json({
      success: true,
      message:
        'Centre link received. Because diagnostic centre viewer portals require controlled download, an Ops retrieval task has been created.',
      case: scanCase,
      opsTask,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * POST /api/scan/cases/:id/consents
 * Step 3: Record explicit non-pre-ticked DPDP consents.
 * Triggers Step 4 -> 5 -> 6 clinical pipeline once files are uploaded.
 */
async function recordDemoPayment(scanCase, method) {
  if (process.env.NODE_ENV !== 'development' ||
      !['upi', 'card', 'netbanking'].includes(method) || scanCase.paymentHold?.status !== 'none' ||
      scanCase.paymentHold?.provider || !Number.isFinite(scanCase.quote?.price) || scanCase.quote.price <= 0) return;
  await ScanCase.updateOne({ _id: scanCase._id, 'demoPayment.completedAt': { $exists: false },
    'paymentHold.status': 'none', 'paymentHold.provider': { $exists: false } },
  { $set: { demoPayment: { method, amount: scanCase.quote.price, completedAt: new Date() } } });
}

export const submitCaseConsents = async (req, res) => {
  let lease;
  try {
    const { id } = req.params;
    const { consents, language = 'en', isMinorOrManaged = false, resumeSubmission = false, demoPaymentMethod } = req.body;

    const scanCase = await ScanCase.findById(id);
    if (!scanCase) return res.status(404).json({ message: 'Scan case not found' });

    const access = await checkCaseAccess(scanCase, req.user, 'canBook');
    if (!access.allowed) return res.status(403).json({ message: access.reason || 'Access denied' });

    if (scanCase.paymentHold?.provider === 'razorpay' &&
        !['authorized_hold', 'captured'].includes(scanCase.paymentHold.status)) {
      return res.status(409).json({ message: 'A verified payment hold is required for this case.' });
    }
    if (consents?.paid_vault === true && (!scanCase.quote?.breakdown?.vaultAddOn ||
        scanCase.paymentHold?.provider !== 'razorpay' ||
        !['authorized_hold', 'captured'].includes(scanCase.paymentHold.status))) {
      return res.status(409).json({ message: 'Paid Vault retention must be included in the verified quote.' });
    }

    if (resumeSubmission) {
      const until = new Date(Date.now() + 10 * 60_000);
      const claim = await ScanCase.updateOne({
        _id: scanCase._id, $or: [{ submissionLeaseUntil: null }, { submissionLeaseUntil: { $lt: new Date() } }],
      }, { $set: { submissionLeaseUntil: until } });
      if (!claim.modifiedCount) return res.status(409).json({ message: 'This case is already being submitted. Refresh its status.' });
      lease = { id: scanCase._id, until };
    }

    const consentMatches = resumeSubmission && consents?.second_opinion === true &&
      ['second_opinion', 'research', 'abha_link', 'paid_vault'].every(type =>
        scanCase.consentRefs.some(item => item.consentType === type &&
          item.agreed === (consents[type] === true) && item.language === language));
    if (resumeSubmission && scanCase.secondOpinionConsented && !['started', 'created', 'uploaded', 'consented'].includes(scanCase.status)) {
      if (!consentMatches) return res.status(409).json({ message: 'Consent was already recorded. Open the case or use Consent Settings.' });
      await recordDemoPayment(scanCase, demoPaymentMethod);
      return res.json({ success: true, case: await ScanCase.findById(id), consents: scanCase.consentRefs });
    }
    const { consents: recorded } = consentMatches ? { consents: scanCase.consentRefs } : await recordCaseConsents({
      scanCase,
      consentsInput: consents,
      language,
      actorUserId: req.user._id,
      actorRole: access.actorRole,
      givenByRelationship: scanCase.actingFor?.relationship || 'self',
      isMinorOrManaged: Boolean(isMinorOrManaged || scanCase.actingFor?.isMinor),
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'] || '',
    });

    await recordDemoPayment(scanCase, demoPaymentMethod);

    // If scan files are already uploaded (and not waiting on Ops centre link download), run Steps 4->6 now!
    let pipelineResult = null;
    const items = await ScanItem.find({
      case: scanCase._id,
      itemRole: { $in: ['scan_dicom', 'film_photo'] },
    });

    if (items.length > 0 && scanCase.status !== 'ops_download_pending') {
      pipelineResult = await ingestService.processClinicalCase(scanCase._id, {
        actorUser: req.user._id,
        actorRole: access.actorRole,
      });
    }

    res.json({
      success: true,
      message: 'DPDP consents recorded with version hash.',
      case: await ScanCase.findById(scanCase._id),
      consents: recorded,
      pipelineResult,
    });
  } catch (err) {
    res.status(err.statusCode || 500).json({ message: err.message, code: err.code });
  } finally {
    if (lease) await ScanCase.updateOne({ _id: lease.id, submissionLeaseUntil: lease.until }, { $unset: { submissionLeaseUntil: '' } }).catch(() => {});
  }
};

/**
 * POST /api/scan/cases/:id/identity-confirm
 * Step 4: Resolve pre-clean identity mismatch (confirm to proceed OR cancel & auto-refund).
 */
export const resolveIdentityMismatch = async (req, res) => {
  try {
    const { id } = req.params;
    const { action = 'confirm', note = '' } = req.body;

    const scanCase = await ScanCase.findById(id);
    if (!scanCase) return res.status(404).json({ message: 'Scan case not found' });

    const access = await checkCaseAccess(scanCase, req.user, 'canBook');
    if (!access.allowed) return res.status(403).json({ message: access.reason || 'Access denied' });

    if (scanCase.status !== 'mismatch_paused') {
      return res.status(400).json({ message: `Case is not paused for identity mismatch (status: ${scanCase.status}).` });
    }

    if (action === 'cancel') {
      await ingestService.rejectAndAutoRefund(
        scanCase,
        `Cancelled by patient due to wrong-patient scan mismatch. ${note}`.trim(),
        req.user._id,
        access.actorRole
      );
      return res.json({
        success: true,
        message: 'Case cancelled due to wrong-patient scan. Check payment status for any applicable release or refund.',
        case: await ScanCase.findById(scanCase._id),
      });
    }

    scanCase.identityCheck.status = 'confirmed_by_patient';
    scanCase.identityCheck.confirmedBy = req.user._id;
    scanCase.identityCheck.confirmedAt = new Date();
    scanCase.identityCheck.confirmationNote = note || 'Confirmed by patient/family';
    scanCase.status = 'consented';
    await scanCase.save();

    await recordScanAuditEvent({
      action: 'IDENTITY_MISMATCH_CONFIRMED',
      caseId: scanCase._id,
      caseNo: scanCase.caseNo,
      actorUser: req.user._id,
      actorRole: access.actorRole,
      copyType: 'clinical',
      reason: scanCase.identityCheck.confirmationNote,
      ipAddress: req.ip,
    });

    const pipelineResult = await ingestService.processClinicalCase(scanCase._id, {
      skipIdentityPause: true,
      actorUser: req.user._id,
      actorRole: access.actorRole,
    });

    res.json({
      success: true,
      message: 'Identity confirmed. Three-copy cleaning and radiologist queuing completed.',
      case: await ScanCase.findById(scanCase._id),
      pipelineResult,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * POST /api/scan/cases/:id/upload-complete
 * Triggers clinical pipeline (if consented) or legacy ingestion.
 */
export const markUploadComplete = async (req, res) => {
  try {
    const { id } = req.params;
    const scanCase = await ScanCase.findById(id);
    if (!scanCase) return res.status(404).json({ message: 'Scan case not found' });

    if (scanCase.secondOpinionConsented) {
      const result = await ingestService.processClinicalCase(scanCase._id, {
        actorUser: req.user._id,
        actorRole: req.user.role,
      });
      return res.json({
        success: true,
        message: 'Clinical safety checks and 3-copy preparation executed.',
        case: await ScanCase.findById(scanCase._id),
        result,
      });
    }

    queueService.enqueue('scan.ingest', { caseId: scanCase._id });
    res.json({
      success: true,
      message: 'Upload marked complete. Pipeline started.',
      case: scanCase,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * GET /api/scan/cases
 * List patient's own cases + cases of family members where canTrack=true.
 */
export const getMyCases = async (req, res) => {
  try {
    if (req.user.role === 'Researcher') {
      return res.status(403).json({ message: 'Researchers cannot browse clinical patient cases.' });
    }

    const familyLinks = await PatientFamilyAccess.find({
      familyUser: req.user._id,
      canTrack: true,
      revokedAt: null,
    });
    const allowedPatientIds = [req.user._id, ...familyLinks.map((l) => l.ownerUser)];

    const cases = await ScanCase.find({ patient: { $in: allowedPatientIds } })
      .sort({ createdAt: -1 })
      .populate('routePlanId');

    res.json({ success: true, cases });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * GET /api/scan/cases/:id
 * Retrieve case details, items, consents, and ops tasks.
 */
export const getCaseById = async (req, res) => {
  try {
    const { id } = req.params;
    const scanCase = await ScanCase.findById(id).populate('routePlanId');
    if (!scanCase) return res.status(404).json({ message: 'Case not found' });

    const access = await checkCaseAccess(scanCase, req.user, 'canTrack');
    if (!access.allowed) {
      return res.status(403).json({ message: access.reason || 'Access denied' });
    }

    const items = await ScanItem.find({ case: scanCase._id }).select('-deidentified.orthancId -radiologistCopy.orthancId');
    const consents = await Consent.find({ case: scanCase._id }).sort({ createdAt: -1 });
    const opsTasks = await ScanOpsTask.find({ case: scanCase._id }).sort({ createdAt: -1 });

    res.json({
      success: true,
      case: scanCase,
      items,
      consents,
      opsTasks,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * GET /api/scan/cases/:id/report
 * Step 10: Returns signed report JSON (or PDF stream if ?format=pdf).
 * Enforces owner or permitted family (`canTrack = true`), audits every clinical view.
 */
export const getCaseReport = async (req, res) => {
  try {
    const { id } = req.params;
    const scanCase = await ScanCase.findById(id);
    if (!scanCase) return res.status(404).json({ message: 'Case not found' });

    if (req.user) {
      const access = await checkCaseAccess(scanCase, req.user, 'canTrack');
      if (!access.allowed) {
        return res.status(403).json({
          message: 'Access denied. Only the patient or an explicitly permitted family member can view this report.',
        });
      }
    }

    if (scanCase.status === 'clinical_lead_review') {
      return res.status(403).json({
        message: 'Report is undergoing Clinical Lead second-check for a major discrepancy before release.',
        status: scanCase.status,
      });
    }

    if (scanCase.status !== 'signed' && scanCase.status !== 'delivered') {
      return res.status(403).json({
        message: 'Report is pending partner radiologist sign-off.',
        status: scanCase.status,
      });
    }

    const report = await RadiologyReport.findOne({ case: scanCase._id });
    if (!report) return res.status(404).json({ message: 'Report record not found' });

    const vaultEntry = await ScanIdentityVault.findOne({ case: scanCase._id });
    const careContext = await CareContext.findOne({ case: scanCase._id });

    if (req.user) {
      await recordScanAuditEvent({
        action: 'CLINICAL_REPORT_VIEWED',
        caseId: scanCase._id,
        caseNo: scanCase.caseNo,
        actorUser: req.user._id,
        actorRole: req.user.role,
        copyType: 'clinical',
        reason: 'Viewed signed clinical report',
        ipAddress: req.ip,
      });
    }

    if (
      req.query?.format === 'pdf' ||
      req.query?.download === 'true' ||
      req.headers?.accept?.includes('application/pdf')
    ) {
      const pdfBuffer = await pdfReportService.generateReportPdf({
        scanCase,
        report,
        patientIdentity: vaultEntry?.clinicalIdentitySnapshot || {},
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="OejaScan-Report-${scanCase.caseNo}.pdf"`);
      res.setHeader('Content-Length', pdfBuffer.length);
      return res.send(pdfBuffer);
    }

    res.json({
      success: true,
      case: scanCase,
      report,
      patientIdentity: vaultEntry?.clinicalIdentitySnapshot || null,
      comparisonMeta: report.centreComparison?.category
        ? OEJA_SCAN_COMPARISON_META[report.centreComparison.category] || null
        : null,
      careContext,
      nextSteps: {
        askDocUrl: '/askdoc',
        askDocFeeInr: 50,
        rekhaHelperUrl: '/patient/rekha/book',
        appointmentsUrl: '/patient/appointments/book',
        vaultUrl: '/patient/vault',
        showTalkToDoctorBanner: report.centreComparison?.category === 'major_difference',
      },
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * GET /api/scan/cases/:id/report/download
 */
export const downloadCaseReportPdf = async (req, res) => {
  try {
    const { id } = req.params;
    const scanCase = await ScanCase.findById(id);
    if (!scanCase) return res.status(404).json({ message: 'Case not found' });

    if (req.user) {
      const access = await checkCaseAccess(scanCase, req.user, 'canTrack');
      if (!access.allowed) return res.status(403).json({ message: 'Access denied' });
    }

    if (scanCase.status !== 'signed' && scanCase.status !== 'delivered') {
      return res.status(403).json({
        message: 'Report is pending partner radiologist sign-off.',
        status: scanCase.status,
      });
    }

    const report = await RadiologyReport.findOne({ case: scanCase._id });
    if (!report) return res.status(404).json({ message: 'Report record not found' });

    const vaultEntry = await ScanIdentityVault.findOne({ case: scanCase._id });
    const pdfBuffer = await pdfReportService.generateReportPdf({
      scanCase,
      report,
      patientIdentity: vaultEntry?.clinicalIdentitySnapshot || {},
    });

    if (req.user) {
      await recordScanAuditEvent({
        action: 'CLINICAL_REPORT_DOWNLOADED',
        caseId: scanCase._id,
        caseNo: scanCase.caseNo,
        actorUser: req.user._id,
        actorRole: req.user.role,
        copyType: 'clinical',
        reason: 'Downloaded signed clinical report PDF',
        ipAddress: req.ip,
      });
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="OejaScan-Report-${scanCase.caseNo}.pdf"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    return res.send(pdfBuffer);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * GET /api/scan/consents/my
 * Settings view: list patient's consents and research withdrawal history.
 */
export const getMyConsents = async (req, res) => {
  try {
    const consents = await Consent.find({ patient: req.user._id })
      .sort({ createdAt: -1 })
      .populate('case', 'caseNo oejaCode researchCode status researchConsented abhaConsented');
    const withdrawals = await ScanResearchWithdrawal.find({ patient: req.user._id }).sort({ withdrawnAt: -1 });
    const policies = await ensureConsentPolicies();

    res.json({
      success: true,
      consents,
      withdrawals,
      policies,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * POST /api/scan/consents/research/withdraw
 * Step 3 & Slide 35: Withdraw optional research consent in Settings.
 */
export const withdrawMyResearchConsent = async (req, res) => {
  try {
    const { caseId = null, reason = 'Patient withdrew research consent in Settings' } = req.body || {};
    const result = await withdrawResearchConsent({
      patientUserId: req.user._id,
      caseId,
      withdrawnBy: req.user._id,
      reason,
      ipAddress: req.ip,
      device: req.headers['user-agent'] || '',
    });
    res.json(result);
  } catch (err) {
    res.status(err.statusCode || 500).json({ message: err.message });
  }
};

/**
 * POST /api/scan/cases/:id/abha/revoke
 * Revoke ABHA link consent for a case.
 */
export const revokeCaseAbhaLink = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body || {};
    const result = await revokeAbhaConsent({
      patientUserId: req.user._id,
      caseId: id,
      actorUserId: req.user._id,
      reason,
      ipAddress: req.ip,
      device: req.headers['user-agent'] || '',
    });
    res.json(result);
  } catch (err) {
    res.status(err.statusCode || 500).json({ message: err.message });
  }
};

/**
 * POST /api/scan/cases/:id/abha/doctor-approval
 * Patient explicitly approves/denies a doctor's ABHA request to view linked report.
 */
export const respondAbhaDoctorApproval = async (req, res) => {
  try {
    const { id } = req.params;
    const { doctorName = 'Treating Physician', doctorHprId = '', decision = 'approved' } = req.body;
    const careContext = await CareContext.findOne({ case: id, patient: req.user._id, status: 'linked' });
    if (!careContext) {
      return res.status(404).json({ message: 'No active ABHA link found for this case.' });
    }

    careContext.doctorViewApprovals.push({
      doctorName,
      doctorHprId,
      requestedAt: new Date(),
      status: decision === 'denied' ? 'denied' : 'approved',
      decidedAt: new Date(),
    });
    await careContext.save();

    await recordScanAuditEvent({
      action: 'ABHA_DOCTOR_VIEW_DECISION',
      caseId: id,
      actorUser: req.user._id,
      actorRole: 'Patient',
      copyType: 'clinical',
      reason: `Patient ${decision} ABHA report view for ${doctorName}`,
      ipAddress: req.ip,
      metadata: { doctorName, doctorHprId, decision },
    });

    res.json({ success: true, careContext });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * POST /api/scan/complaints
 * Step 11: Patient raises a complaint routed to Ops / Grievance Officer.
 */
export const createPatientComplaint = async (req, res) => {
  try {
    const { caseId, category = 'other', subject, description } = req.body;
    if (!subject || !description) {
      return res.status(400).json({ message: 'Subject and description are required.' });
    }

    const isSecurityOrLeak = ['privacy_consent', 'data_leak_suspected'].includes(category);
    const ticketNo = `CMP-${Date.now().toString().slice(-6)}-${crypto.randomInt(100, 999)}`;
    const certInDeadlineAt = isSecurityOrLeak ? new Date(Date.now() + 6 * 60 * 60 * 1000) : undefined;

    const complaint = await ScanComplaint.create({
      ticketNo,
      case: caseId || undefined,
      raisedBy: req.user._id,
      category,
      severity: isSecurityOrLeak ? 'critical' : category === 'major_discrepancy_followup' ? 'high' : 'medium',
      subject,
      description,
      certInReportable: isSecurityOrLeak,
      certInDeadlineAt,
    });

    await recordScanAuditEvent({
      action: 'PATIENT_COMPLAINT_CREATED',
      caseId: caseId || null,
      actorUser: req.user._id,
      actorRole: req.user.role,
      copyType: 'none',
      reason: `Complaint ${ticketNo} (${category}): ${subject}`,
      ipAddress: req.ip,
      metadata: { ticketNo, category, certInReportable: isSecurityOrLeak },
    });

    res.status(201).json({ success: true, complaint });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * GET /api/scan/complaints
 */
export const getMyComplaints = async (req, res) => {
  try {
    const complaints = await ScanComplaint.find({ raisedBy: req.user._id })
      .sort({ createdAt: -1 })
      .populate('case', 'caseNo oejaCode status');
    res.json({ success: true, complaints });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// --- LEGACY COMPATIBILITY HANDLERS ---

export const acceptQuote = async (req, res) => {
  return res.status(410).json({ message: 'Use verified OejaScan checkout for payments.' });
};

export const verifyPayment = async (req, res) => {
  return res.status(410).json({ message: 'Use verified OejaScan checkout for payments.' });
};

export const saveUnroutableToVault = async (req, res) => {
  try {
    const { id } = req.params;
    const scanCase = await ScanCase.findById(id);
    if (!scanCase) return res.status(404).json({ message: 'Case not found' });

    const items = await ScanItem.find({ case: scanCase._id });
    const primaryItem = items[0];
    const patientDoc = await Patient.findOne({ user: scanCase.patient });

    const vaultRecord = new MedicalRecord({
      patient: patientDoc ? patientDoc._id : scanCase.patient,
      fileUrl: primaryItem
        ? storageService.generateSignedUrl(primaryItem.bucket, primaryItem.fileKey, 10, 'patient')
        : '',
      fileKey: primaryItem?.fileKey || '',
      type: 'Report',
      source: 'scan',
      recordType: 'Uploaded Document',
      condition: 'Archived Health Scan',
      diagnosis: 'Uploaded to Personal Health Vault for safekeeping',
      doctorNotes: 'Preserved at patient request at zero charge.',
    });
    await vaultRecord.save();

    scanCase.vaultRecordId = vaultRecord._id;
    scanCase.savedToVault = true;
    await scanCase.save();

    res.json({
      success: true,
      message: 'Files safely archived to your Personal Health Vault free of charge.',
      vaultRecordId: vaultRecord._id,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * GET /api/scan/storage/file/:token
 * Streams short-lived (10-min) RBAC-verified files with full audit logging.
 */
export const streamSignedFile = async (req, res) => {
  try {
    const { token } = req.params;
    const verification = storageService.verifySignedToken(token);
    if (!verification.valid) {
      return res.status(401).json({ message: `Invalid or expired signed URL: ${verification.error}` });
    }

    const { bucket, fileKey, role, caseId, actorUserId } = verification;
    const buffer = await storageService.readFile(bucket, fileKey);

    try {
      await recordScanAuditEvent({
        action: 'SIGNED_FILE_ACCESSED',
        caseId: caseId || null,
        actorUser: actorUserId || null,
        actorRole: role || 'client',
        copyType: ['clinical', 'radiologist', 'research'].includes(bucket) ? bucket : 'clinical',
        reason: `Streamed ${bucket}/${path.basename(fileKey)} via short-lived signed link`,
        ipAddress: req.ip,
      });
    } catch {
      // Non-blocking audit failure on static file stream
    }

    const ext = path.extname(fileKey).toLowerCase();
    let contentType = 'application/octet-stream';
    if (['.jpg', '.jpeg'].includes(ext)) contentType = 'image/jpeg';
    else if (ext === '.png') contentType = 'image/png';
    else if (ext === '.pdf') contentType = 'application/pdf';
    else if (ext === '.dcm') contentType = 'application/dicom';
    else if (ext === '.txt') contentType = 'text/plain';

    res.setHeader('Content-Type', contentType);
    const dispositionType = ext === '.pdf' ? 'attachment' : 'inline';
    res.setHeader('Content-Disposition', `${dispositionType}; filename="${path.basename(fileKey)}"`);
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
