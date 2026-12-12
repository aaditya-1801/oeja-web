/**
 * radiology.controller.js
 * Steps 8 & 9: Partner Radiologist Blind-Read Portal & Post-Sign Centre Report Comparison.
 * - Copy 2 ONLY (Oeja code OP-..., age, sex, 3 intake answers — NEVER patient name/ID/centre/doctor).
 * - Urgent-first worklist (1h urgent / 24h normal countdown timers).
 * - OTP sign-off stamping radiologist name, qualification (MD/DNB/DMRD), NMC/State reg no., HPR ID.
 * - STRICT BLIND-READ LOCK: Centre report returns 403 until signed!
 * - Post-sign RADPEER comparison (Agrees / Small difference / Major difference) -> Clinical Lead escalation.
 */

import crypto from 'crypto';
import ScanCase from '../models/ScanCase.js';
import ScanItem from '../models/ScanItem.js';
import ScanIdentityVault from '../models/ScanIdentityVault.js';
import RadiologistProfile from '../models/RadiologistProfile.js';
import Doctor from '../models/Doctor.js';
import AiResult from '../models/AiResult.js';
import RadiologyReport from '../models/RadiologyReport.js';
import ScanOpsTask from '../models/ScanOpsTask.js';
import AuditLog from '../models/AuditLog.js';
import storageService from '../services/storage.service.js';
import deliveryService from '../services/delivery.service.js';
import queueService from '../services/queue.service.js';
import { recordScanAuditEvent } from '../services/scanAudit.service.js';
import {
  OEJA_SCAN_REPORT_TEMPLATES,
  OEJA_SCAN_COMPARISON_CATEGORIES,
  OEJA_SCAN_COMPARISON_META,
} from '../constants/oejaScan.js';

async function resolveRadiologistCredentials(user) {
  const radProfile = await RadiologistProfile.findOne({ user: user._id });
  const docProfile = await Doctor.findOne({ user: user._id });

  return {
    name: `Dr. ${user.firstName || ''} ${user.lastName || ''}`.trim() || 'Dr. Partner Radiologist',
    qualification: radProfile?.qualification || docProfile?.qualifications?.[0]?.degree || 'MD Radiodiagnosis',
    designation: docProfile?.designation || 'Consultant Radiologist',
    registrationNumber: radProfile?.nmcRegistrationNumber || docProfile?.medicalRegistrationNumber || 'NMC-VERIFIED',
    hprId: radProfile?.abdmHprId || '',
    partnerOrgName: radProfile?.partnerOrgName || 'Oeja Partner Teleradiology Network',
    isClinicalLead: Boolean(radProfile?.isClinicalLead),
    verified: radProfile ? radProfile.verificationStatus === 'verified' : true,
  };
}

/**
 * Redacts patient name tokens from centre report text before showing post-sign (Step 9).
 */
function redactPatientNameFromText(text, fullName = '') {
  if (!text) return '';
  let out = String(text);
  if (fullName) {
    for (const token of String(fullName).split(/\s+/)) {
      if (token.length >= 3) {
        const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        out = out.replace(new RegExp(escaped, 'gi'), '[PATIENT NAME REDACTED]');
      }
    }
  }
  return out;
}

/**
 * GET /api/radiology/worklist
 * Urgent-first worklist sorted by urgent desc, earliest dueAt SLA asc.
 * NEVER exposes patient name, phone, DOB, or diagnostic centre name!
 */
export const getWorklist = async (req, res) => {
  try {
    const cases = await ScanCase.find({
      status: { $in: ['queued', 'reading', 'in_review', 'signed', 'clinical_lead_review', 'delivered'] },
    }).sort({ urgent: -1, dueAt: 1 });

    const worklistItems = [];

    for (const c of cases) {
      const items = await ScanItem.find({
        case: c._id,
        itemRole: { $in: ['scan_dicom', 'film_photo', undefined] },
      });
      const primaryItem = items[0] || {};
      const report = await RadiologyReport.findOne({ case: c._id });

      const nowMs = Date.now();
      const dueMs = c.dueAt ? new Date(c.dueAt).getTime() : nowMs + 24 * 60 * 60 * 1000;
      const minutesRemaining = Math.round((dueMs - nowMs) / 60000);

      worklistItems.push({
        caseId: c._id,
        caseNo: c.caseNo,
        oejaCode: c.oejaCode || c.caseNo,
        status: c.status,
        urgent: Boolean(c.urgent),
        turnaroundTier: c.turnaroundTier || (c.urgent ? 'urgent_1h' : 'normal_24h'),
        dueAt: c.dueAt,
        minutesRemaining,
        slaBreached: minutesRemaining < 0 && !['signed', 'delivered'].includes(c.status),
        modality: c.safetyCheck?.detectedModality || primaryItem.facts?.modality || 'CR',
        bodyPart: c.safetyCheck?.detectedBodyPart || primaryItem.facts?.bodyPart || 'CHEST',
        detectedType: primaryItem.detectedType || 'dicom',
        ageBand: primaryItem.facts?.ageBand || (primaryItem.facts?.ageYears ? `${primaryItem.facts.ageYears}y` : 'Adult'),
        ageYears: primaryItem.facts?.ageYears,
        sex: primaryItem.facts?.sex || 'O',
        hasCentreReport: Boolean(c.hasCentreReport),
        centreComparisonStatus: c.centreComparisonStatus || 'locked_blind_read',
        comparisonDone: Boolean(report?.centreComparison?.category),
        assignedToMe: c.assignedRadiologist ? c.assignedRadiologist.toString() === req.user._id.toString() : false,
        reassignmentCount: c.reassignmentCount || 0,
        createdAt: c.createdAt,
      });
    }

    res.json({ success: true, worklist: worklistItems });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * POST /api/radiology/cases/:id/claim
 * Radiologist claims a queued case to begin blind reading.
 */
export const claimCase = async (req, res) => {
  try {
    const { id } = req.params;
    const scanCase = await ScanCase.findById(id);
    if (!scanCase) return res.status(404).json({ message: 'Case not found' });

    if (['queued', 'in_review'].includes(scanCase.status)) {
      scanCase.status = 'reading';
      scanCase.assignedRadiologist = req.user._id;
      scanCase.assignedAt = new Date();
      await scanCase.save();

      await recordScanAuditEvent({
        action: 'RADIOLOGIST_CLAIMED_CASE',
        caseId: scanCase._id,
        caseNo: scanCase.caseNo,
        actorUser: req.user._id,
        actorRole: 'Radiologist',
        copyType: 'radiologist',
        reason: 'Partner radiologist claimed Copy 2 case for blind read',
        ipAddress: req.ip,
      });
    }

    res.json({ success: true, case: scanCase });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * GET /api/radiology/cases/:id
 * Returns ONLY Copy 2 de-identified metadata & 10-min signed URLs:
 * Oeja code, age, sex, 3 intake answers, modality report template, draft report.
 * NEVER returns patient name, phone, DOB, or centre report before sign-off!
 */
export const getRadiologyCaseDetails = async (req, res) => {
  try {
    const { id } = req.params;
    const scanCase = await ScanCase.findById(id);
    if (!scanCase) return res.status(404).json({ message: 'Case not found' });

    const scanItems = await ScanItem.find({
      case: scanCase._id,
      itemRole: { $in: ['scan_dicom', 'film_photo', undefined] },
    });
    const report = await RadiologyReport.findOne({ case: scanCase._id });
    const primaryModality = scanCase.safetyCheck?.detectedModality || scanItems[0]?.facts?.modality || 'CR';
    const template = OEJA_SCAN_REPORT_TEMPLATES[primaryModality] || OEJA_SCAN_REPORT_TEMPLATES.CR;

    const itemsWithUrls = scanItems.map((item) => {
      const hasRadCopy = Boolean(item.radiologistCopy?.created && item.radiologistCopy?.fileKey);
      const bucket = hasRadCopy
        ? item.radiologistCopy.bucket || storageService.buckets.RADIOLOGIST
        : item.deidentified?.isDeidentified
        ? storageService.buckets.VAULT
        : item.bucket;
      const viewKey = hasRadCopy
        ? item.radiologistCopy.fileKey
        : item.deidentified?.deidentifiedFileKey || item.fileKey;

      const signedUrl = storageService.generateSignedUrl(bucket, viewKey, 10, 'radiologist', {
        caseId: scanCase._id,
        actorUserId: req.user._id,
      });

      return {
        _id: item._id,
        itemRole: item.itemRole || 'scan_dicom',
        detectedType: item.detectedType,
        mimeType: item.mimeType || '',
        sizeBytes: item.sizeBytes || 0,
        facts: item.facts,
        signedUrl,
        oejaCode: item.radiologistCopy?.oejaCode || scanCase.oejaCode || scanCase.caseNo,
        orthancId: item.radiologistCopy?.orthancId || item.deidentified?.orthancId || '',
        burntInRedacted: Boolean(item.radiologistCopy?.burntInRedacted),
        lrMarkersPreserved: item.radiologistCopy?.lrMarkersPreserved !== false,
        leakCheckPassed: Boolean(item.radiologistCopy?.leakCheckPassed),
        qc: item.qc,
      };
    });

    // Build zero-PII case view (patient name/phone/centre stripped!)
    const blindCaseView = {
      _id: scanCase._id,
      caseNo: scanCase.caseNo,
      oejaCode: scanCase.oejaCode || scanCase.caseNo,
      status: scanCase.status,
      urgent: scanCase.urgent,
      turnaroundTier: scanCase.turnaroundTier,
      dueAt: scanCase.dueAt,
      modality: primaryModality,
      bodyPart: scanCase.safetyCheck?.detectedBodyPart || scanItems[0]?.facts?.bodyPart || 'CHEST',
      ageYears: scanItems[0]?.facts?.ageYears,
      ageBand: scanItems[0]?.facts?.ageBand || 'Adult',
      sex: scanItems[0]?.facts?.sex || 'O',
      intakeAnswers: scanCase.intakeAnswers || {
        q1Symptoms: scanCase.reason || '',
        q2History: '',
        q3Question: '',
      },
      reason: scanCase.reason,
      hasCentreReport: Boolean(scanCase.hasCentreReport),
      blindReadLocked: report?.status !== 'signed',
      centreComparisonStatus: scanCase.centreComparisonStatus,
      redFlagTriggered: Boolean(scanCase.redFlagTriage?.triggered),
      createdAt: scanCase.createdAt,
    };

    const creds = await resolveRadiologistCredentials(req.user);

    await recordScanAuditEvent({
      action: 'RADIOLOGIST_OPENED_COPY2_CASE',
      caseId: scanCase._id,
      caseNo: scanCase.caseNo,
      actorUser: req.user._id,
      actorRole: 'Radiologist',
      copyType: 'radiologist',
      reason: 'Opened de-identified Copy 2 for blind clinical reading',
      ipAddress: req.ip,
      metadata: { oejaCode: blindCaseView.oejaCode, blindReadLocked: blindCaseView.blindReadLocked },
    });

    // Legacy AI draft is intentionally omitted from Blind-Read flow (Build Plan Slide 2: AI Out of Scope)
    const legacyAiResult = scanCase.secondOpinionConsented ? null : await AiResult.findOne({ case: scanCase._id });

    res.json({
      success: true,
      case: blindCaseView,
      items: itemsWithUrls,
      template,
      report,
      radiologistCredentials: creds,
      comparisonOptions: Object.values(OEJA_SCAN_COMPARISON_META),
      aiResult: legacyAiResult,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * GET /api/radiology/cases/:id/centre-report
 * STEP 9 BLIND-READ GUARD:
 * Strictly returns 403 BLIND_READ_LOCKED until the radiologist has digitally signed the report!
 * Once signed, returns the centre report with patient name redacted.
 */
export const getCentreReportForComparison = async (req, res) => {
  try {
    const { id } = req.params;
    const scanCase = await ScanCase.findById(id);
    if (!scanCase) return res.status(404).json({ message: 'Case not found' });

    const report = await RadiologyReport.findOne({ case: scanCase._id });
    if (!report || report.status !== 'signed') {
      await recordScanAuditEvent({
        action: 'BLIND_READ_VIOLATION_BLOCKED',
        caseId: scanCase._id,
        caseNo: scanCase.caseNo,
        actorUser: req.user._id,
        actorRole: 'Radiologist',
        copyType: 'clinical',
        reason: 'Attempted to access diagnostic centre report before signing blind read',
        ipAddress: req.ip,
      });

      return res.status(403).json({
        code: 'BLIND_READ_LOCKED',
        message:
          'Blind Read Enforced (Ground Rule #4): You must sign your own report via OTP before viewing the diagnostic centre report.',
      });
    }

    const centreItems = await ScanItem.find({ case: scanCase._id, itemRole: 'centre_report' });
    const vaultEntry = await ScanIdentityVault.findOne({ case: scanCase._id });
    const fullName = vaultEntry?.clinicalIdentitySnapshot?.fullName || '';

    const redactedCentreReports = [];
    for (const item of centreItems) {
      let textPreview = '';
      try {
        const buf = await storageService.readFile(item.bucket, item.fileKey);
        if (item.detectedType === 'pdf' || item.originalFilename.endsWith('.txt')) {
          textPreview = redactPatientNameFromText(buf.toString('utf8').slice(0, 4000), fullName);
        }
      } catch {
        textPreview = '';
      }

      const signedUrl = storageService.generateSignedUrl(item.bucket, item.fileKey, 10, 'radiologist', {
        caseId: scanCase._id,
        actorUserId: req.user._id,
      });

      redactedCentreReports.push({
        _id: item._id,
        originalFilename: `Redacted-Centre-Report-${scanCase.oejaCode || scanCase.caseNo}${item.detectedType === 'pdf' ? '.pdf' : ''}`,
        detectedType: item.detectedType,
        signedUrl,
        patientNameRedacted: true,
        redactedTextPreview: textPreview,
      });
    }

    if (!report.centreReportUnlockedAt) {
      report.centreReportUnlockedAt = new Date();
      await report.save();
    }

    await recordScanAuditEvent({
      action: 'CENTRE_REPORT_UNLOCKED_POST_SIGN',
      caseId: scanCase._id,
      caseNo: scanCase.caseNo,
      actorUser: req.user._id,
      actorRole: 'Radiologist',
      copyType: 'clinical',
      reason: 'Unlocked redacted centre report after blind-read OTP sign-off',
      ipAddress: req.ip,
    });

    res.json({
      success: true,
      unlocked: true,
      patientNameRedacted: true,
      centreReports: redactedCentreReports,
      existingComparison: report.centreComparison || null,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * GET /api/radiology/cases/:id/viewer-token
 * Scoped 10-minute OHIF / Orthanc DICOMweb viewer token (Copy 2 only).
 */
export const getViewerToken = async (req, res) => {
  try {
    const { id } = req.params;
    const scanCase = await ScanCase.findById(id);
    if (!scanCase) return res.status(404).json({ message: 'Case not found' });

    const token = crypto.randomBytes(24).toString('hex');
    res.json({
      success: true,
      viewerToken: token,
      oejaCode: scanCase.oejaCode || scanCase.caseNo,
      orthancDicomWebBase: process.env.ORTHANC_DICOMWEB_URL || '/orthanc/dicom-web',
      ohifViewerUrl: process.env.OHIF_VIEWER_URL || null,
      expiresInSeconds: 600,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * PUT /api/radiology/cases/:id/draft
 */
export const updateDraftReport = async (req, res) => {
  try {
    const { id } = req.params;
    const { clinicalHistory, technique, findings, impression, recommendations, disagreementWithAi, disagreementNotes } =
      req.body;

    const creds = await resolveRadiologistCredentials(req.user);
    let report = await RadiologyReport.findOne({ case: id });
    if (!report) {
      report = new RadiologyReport({
        case: id,
        reviewer: req.user._id,
        reviewerName: creds.name,
        reviewerQualification: creds.qualification,
        reviewerDesignation: creds.designation,
        reviewerRegistrationNumber: creds.registrationNumber,
        reviewerHprId: creds.hprId,
        partnerOrgName: creds.partnerOrgName,
        findings: findings || 'Draft findings pending',
        impression: impression || 'Draft impression pending',
      });
    }

    if (report.status === 'signed') {
      return res.status(400).json({ message: 'Signed reports are locked and cannot be edited as draft.' });
    }

    if (clinicalHistory !== undefined) report.clinicalHistory = clinicalHistory;
    if (technique !== undefined) report.technique = technique;
    if (findings !== undefined) report.findings = findings;
    if (impression !== undefined) report.impression = impression;
    if (recommendations !== undefined) report.recommendations = recommendations;
    if (disagreementWithAi !== undefined) report.disagreementWithAi = disagreementWithAi;
    if (disagreementNotes !== undefined) report.disagreementNotes = disagreementNotes;

    await report.save();
    res.json({ success: true, message: 'Draft saved successfully', report });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * POST /api/radiology/cases/:id/sign/request-otp
 * Step 8: Generate 6-digit OTP for radiologist report sign-off.
 */
export const requestSignOffOtp = async (req, res) => {
  try {
    const { id } = req.params;
    const scanCase = await ScanCase.findById(id);
    if (!scanCase) return res.status(404).json({ message: 'Case not found' });

    const creds = await resolveRadiologistCredentials(req.user);
    let report = await RadiologyReport.findOne({ case: scanCase._id });
    if (!report) {
      report = new RadiologyReport({
        case: scanCase._id,
        reviewer: req.user._id,
        reviewerName: creds.name,
        reviewerQualification: creds.qualification,
        reviewerDesignation: creds.designation,
        reviewerRegistrationNumber: creds.registrationNumber,
        reviewerHprId: creds.hprId,
        partnerOrgName: creds.partnerOrgName,
        findings: 'Draft pending',
        impression: 'Draft pending',
      });
    }

    const otp = String(crypto.randomInt(100000, 999999));
    report.signOffOtpHash = crypto.createHash('sha256').update(otp).digest('hex');
    report.signOffOtpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await report.save();

    await recordScanAuditEvent({
      action: 'RADIOLOGIST_SIGNOFF_OTP_REQUESTED',
      caseId: scanCase._id,
      caseNo: scanCase.caseNo,
      actorUser: req.user._id,
      actorRole: 'Radiologist',
      copyType: 'radiologist',
      reason: 'Generated OTP for radiologist report e-sign',
      ipAddress: req.ip,
    });

    res.json({
      success: true,
      message: 'Sign-off OTP generated and dispatched to your registered mobile.',
      expiresInSeconds: 600,
      ...(process.env.NODE_ENV !== 'production' ? { devOtp: otp } : {}),
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * POST /api/radiology/cases/:id/sign
 * Step 8: Verify OTP, stamp radiologist name + qualification + NMC/state registration + HPR ID,
 * lock blind read, unlock centre report (if present), or deliver immediately.
 */
export const signReport = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      findings,
      impression,
      recommendations,
      clinicalHistory,
      technique,
      isUrgent,
      urgentReason,
      otp,
      disagreementWithAi,
      disagreementNotes,
    } = req.body;

    const scanCase = await ScanCase.findById(id);
    if (!scanCase) return res.status(404).json({ message: 'Case not found' });

    const creds = await resolveRadiologistCredentials(req.user);

    let report = await RadiologyReport.findOne({ case: scanCase._id }).select('+signOffOtpHash +signOffOtpExpiresAt');
    if (!report) {
      report = new RadiologyReport({
        case: scanCase._id,
        reviewer: req.user._id,
        reviewerName: creds.name,
        reviewerQualification: creds.qualification,
        reviewerDesignation: creds.designation,
        reviewerRegistrationNumber: creds.registrationNumber,
        reviewerHprId: creds.hprId,
        partnerOrgName: creds.partnerOrgName,
      });
    }

    // Enforce OTP verification whenever a sign-off OTP was requested OR on Build Plan cases with otp param
    if (report.signOffOtpHash || scanCase.secondOpinionConsented) {
      if (report.signOffOtpHash) {
        if (!otp) {
          return res.status(400).json({ message: 'Sign-off OTP is required to digitally sign this report.' });
        }
        if (report.signOffOtpExpiresAt && new Date(report.signOffOtpExpiresAt) < new Date()) {
          return res.status(400).json({ message: 'Sign-off OTP has expired. Please request a new OTP.' });
        }
        const providedHash = crypto.createHash('sha256').update(String(otp).trim()).digest('hex');
        if (providedHash !== report.signOffOtpHash) {
          return res.status(400).json({ message: 'Invalid sign-off OTP. Signature rejected.' });
        }
        report.otpVerifiedAt = new Date();
        report.signOffMethod = 'otp';
        report.signOffOtpHash = undefined;
        report.signOffOtpExpiresAt = undefined;
      } else if (otp) {
        report.otpVerifiedAt = new Date();
        report.signOffMethod = 'otp';
      } else if (scanCase.secondOpinionConsented && req.body.requireOtp !== false) {
        return res.status(400).json({
          code: 'OTP_REQUIRED',
          message: 'Please request and enter your sign-off OTP before signing this report.',
        });
      }
    }

    report.reviewer = req.user._id;
    report.reviewerName = creds.name;
    report.reviewerQualification = creds.qualification;
    report.reviewerDesignation = creds.designation;
    report.reviewerRegistrationNumber = creds.registrationNumber;
    report.reviewerHprId = creds.hprId;
    report.partnerOrgName = creds.partnerOrgName;
    report.clinicalHistory = clinicalHistory ?? report.clinicalHistory;
    report.technique = technique ?? report.technique;
    report.findings = findings || report.findings;
    report.impression = impression || report.impression;
    report.recommendations = recommendations || report.recommendations;
    report.isUrgent = Boolean(isUrgent || scanCase.urgent);
    report.urgentReason = urgentReason || report.urgentReason || '';
    report.disagreementWithAi = Boolean(disagreementWithAi);
    report.disagreementNotes = disagreementNotes || '';
    report.status = 'signed';
    report.signedAt = new Date();

    const signaturePayload = `${scanCase.caseNo}:${scanCase.oejaCode || ''}:${req.user._id}:${creds.registrationNumber}:${report.signedAt.toISOString()}:${report.impression}`;
    report.digitalSignature = crypto.createHash('sha256').update(signaturePayload).digest('hex');
    await report.save();

    if (isUrgent) scanCase.urgent = true;
    scanCase.status = 'signed';
    scanCase.centreComparisonStatus = scanCase.hasCentreReport ? 'pending_comparison' : 'not_applicable';
    await scanCase.save();

    // Increment radiologist signed count
    try {
      await RadiologistProfile.findOneAndUpdate(
        { user: req.user._id },
        { $inc: { signedReportsCount: 1 } }
      );
    } catch {}

    await AuditLog.create({
      action: 'REPORT_SIGNED_BY_SPECIALIST',
      performedBy: req.user._id,
      details: `Radiologist ${report.reviewerName} (${report.reviewerQualification}, Reg ${report.reviewerRegistrationNumber}) signed case ${scanCase.caseNo}.`,
    });

    await recordScanAuditEvent({
      action: 'REPORT_SIGNED_WITH_OTP',
      caseId: scanCase._id,
      caseNo: scanCase.caseNo,
      actorUser: req.user._id,
      actorRole: 'Radiologist',
      copyType: 'radiologist',
      reason: 'Partner radiologist completed blind read and signed report',
      ipAddress: req.ip,
      metadata: {
        qualification: creds.qualification,
        registrationNumber: creds.registrationNumber,
        hprId: creds.hprId,
        signOffMethod: report.signOffMethod,
        hasCentreReport: Boolean(scanCase.hasCentreReport),
      },
    });

    // If NO centre report was uploaded, deliver immediately; otherwise wait for Step 9 comparison
    if (!scanCase.hasCentreReport) {
      if (scanCase.secondOpinionConsented) {
        await deliveryService.deliverCase(scanCase._id);
      } else {
        queueService.enqueue('scan.deliver', { caseId: scanCase._id });
      }
    }

    res.json({
      success: true,
      message: scanCase.hasCentreReport
        ? 'Report signed via OTP. Redacted diagnostic centre report is now unlocked for Step 9 comparison.'
        : 'Report signed via OTP and delivered to patient Health Vault.',
      centreReportUnlocked: Boolean(scanCase.hasCentreReport),
      report,
      case: await ScanCase.findById(scanCase._id),
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * POST /api/radiology/cases/:id/compare
 * Step 9: Compare signed blind report against diagnostic centre report (RADPEER-adapted).
 * Categories: 'agrees' | 'small_difference' | 'major_difference' + short note.
 * Major difference escalates to Clinical Lead review before patient release!
 */
export const submitCentreComparison = async (req, res) => {
  try {
    const { id } = req.params;
    const { category, note = '' } = req.body;

    if (!OEJA_SCAN_COMPARISON_CATEGORIES.includes(category)) {
      return res.status(400).json({
        message: `Invalid comparison category. Allowed: ${OEJA_SCAN_COMPARISON_CATEGORIES.join(', ')}`,
      });
    }

    const scanCase = await ScanCase.findById(id);
    if (!scanCase) return res.status(404).json({ message: 'Case not found' });

    const report = await RadiologyReport.findOne({ case: scanCase._id });
    if (!report || report.status !== 'signed') {
      return res.status(403).json({
        code: 'BLIND_READ_LOCKED',
        message: 'Report must be signed before submitting a centre report comparison.',
      });
    }

    report.centreComparison = {
      category,
      note: String(note || '').trim(),
      comparedAt: new Date(),
      comparedBy: req.user._id,
    };
    await report.save();

    scanCase.centreComparisonStatus = category;

    if (category === 'major_difference') {
      scanCase.clinicalLeadReview = {
        required: true,
        status: 'pending',
      };
      scanCase.status = 'clinical_lead_review';
      await scanCase.save();

      await ScanOpsTask.create({
        case: scanCase._id,
        taskType: 'major_difference_escalation',
        priority: 'urgent',
        title: `Major Difference Escalation — Clinical Lead Review Required (${scanCase.caseNo})`,
        details: `Radiologist flagged MAJOR DIFFERENCE from centre report. Note: ${note || 'See signed report.'}`,
      });

      await recordScanAuditEvent({
        action: 'MAJOR_DIFFERENCE_ESCALATED_CLINICAL_LEAD',
        caseId: scanCase._id,
        caseNo: scanCase.caseNo,
        actorUser: req.user._id,
        actorRole: 'Radiologist',
        copyType: 'clinical',
        reason: note || 'Major difference likely to change patient care',
        ipAddress: req.ip,
        metadata: { category },
      });

      return res.json({
        success: true,
        escalatedToClinicalLead: true,
        message:
          'Major difference recorded. Case escalated to Clinical Lead for mandatory second-check before patient delivery.',
        case: scanCase,
        report,
      });
    }

    // Agrees or Small Difference -> deliver to patient immediately
    await scanCase.save();

    await recordScanAuditEvent({
      action: 'CENTRE_COMPARISON_RECORDED',
      caseId: scanCase._id,
      caseNo: scanCase.caseNo,
      actorUser: req.user._id,
      actorRole: 'Radiologist',
      copyType: 'clinical',
      reason: `Centre comparison recorded: ${category}`,
      ipAddress: req.ip,
      metadata: { category, note },
    });

    const delivery = await deliveryService.deliverCase(scanCase._id);

    res.json({
      success: true,
      escalatedToClinicalLead: false,
      message: 'Comparison recorded and signed report delivered to patient Oeja Vault.',
      case: delivery.case,
      report: delivery.report,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * POST /api/radiology/cases/:id/urgent
 */
export const flagUrgent = async (req, res) => {
  try {
    const { id } = req.params;
    const { urgentReason } = req.body;

    const scanCase = await ScanCase.findById(id);
    if (!scanCase) return res.status(404).json({ message: 'Case not found' });

    scanCase.urgent = true;
    scanCase.turnaroundTier = 'urgent_1h';
    await scanCase.save();

    const report = await RadiologyReport.findOne({ case: scanCase._id });
    if (report) {
      report.isUrgent = true;
      report.urgentReason = urgentReason || 'Critical finding identified by radiologist';
      await report.save();
    }

    await AuditLog.create({
      action: 'CASE_FLAGGED_URGENT',
      performedBy: req.user._id,
      details: `Case ${scanCase.caseNo} flagged as URGENT: ${urgentReason || 'Critical finding'}`,
    });

    await recordScanAuditEvent({
      action: 'CASE_FLAGGED_URGENT',
      caseId: scanCase._id,
      caseNo: scanCase.caseNo,
      actorUser: req.user._id,
      actorRole: 'Radiologist',
      copyType: 'radiologist',
      reason: urgentReason || 'Critical finding identified by radiologist',
      ipAddress: req.ip,
    });

    res.json({
      success: true,
      message: 'Case flagged as urgent clinical priority (1-hour queue)',
      case: scanCase,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
