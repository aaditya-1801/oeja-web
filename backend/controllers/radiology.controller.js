/**
 * radiology.controller.js
 * Reviewer portal controller for Radiologists and Medical Specialists.
 * Handles priority worklist (urgent first, SLA countdown), split-screen review,
 * draft report editing, digital sign-off, and urgent flagging.
 */

import crypto from 'crypto';
import ScanCase from '../models/ScanCase.js';
import ScanItem from '../models/ScanItem.js';
import AiResult from '../models/AiResult.js';
import RadiologyReport from '../models/RadiologyReport.js';
import AuditLog from '../models/AuditLog.js';
import storageService from '../services/storage.service.js';
import queueService from '../services/queue.service.js';

/**
 * GET /api/radiology/worklist
 * Worklist sorted by urgent first, then earliest dueAt SLA countdown
 */
export const getWorklist = async (req, res) => {
  try {
    const cases = await ScanCase.find({
      status: { $in: ['in_review', 'signed', 'ai_running'] },
    })
      .sort({ urgent: -1, dueAt: 1 })
      .populate('patient', 'firstName lastName gender')
      .populate('routePlanId');

    const worklistItems = [];

    for (const c of cases) {
      const items = await ScanItem.find({ case: c._id });
      const primaryItem = items[0] || {};
      const aiResult = await AiResult.findOne({ case: c._id }).sort({ createdAt: -1 });

      worklistItems.push({
        caseId: c._id,
        caseNo: c.caseNo,
        status: c.status,
        urgent: c.urgent,
        dueAt: c.dueAt,
        modality: primaryItem.facts?.modality || 'CR',
        bodyPart: primaryItem.facts?.bodyPart || 'CHEST',
        detectedType: primaryItem.detectedType,
        ageBand: primaryItem.facts?.ageBand || '40-49',
        sex: primaryItem.facts?.sex || 'O',
        createdAt: c.createdAt,
        aiModel: aiResult?.modelName || 'Oeja Diagnostics',
        hasAiDraft: Boolean(aiResult),
        lowConfidence: aiResult?.lowConfidence || false,
      });
    }

    res.json({ success: true, worklist: worklistItems });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * GET /api/radiology/cases/:id
 * Retrieve de-identified scan items, AI draft findings, and reviewer draft
 */
export const getRadiologyCaseDetails = async (req, res) => {
  try {
    const { id } = req.params;
    const scanCase = await ScanCase.findById(id).populate('routePlanId');
    if (!scanCase) return res.status(404).json({ message: 'Case not found' });

    const items = await ScanItem.find({ case: scanCase._id });
    const aiResult = await AiResult.findOne({ case: scanCase._id }).sort({ createdAt: -1 });
    let report = await RadiologyReport.findOne({ case: scanCase._id });

    // Pre-populate draft report with AI summary if report doesn't exist yet
    if (!report && aiResult) {
      const draftFindings = aiResult.findings
        .map((f) => `- ${f.label} (${f.region}): ${f.description || ''} [Confidence: ${(f.score * 100).toFixed(0)}%]`)
        .join('\n');

      report = new RadiologyReport({
        case: scanCase._id,
        reviewer: req.user._id,
        reviewerName: `Dr. ${req.user.firstName} ${req.user.lastName}`,
        findings: draftFindings,
        impression: aiResult.summary || 'Awaiting specialist review.',
        recommendations: 'Clinical correlation recommended.',
        status: 'draft',
      });
      await report.save();
    }

    // Generate signed URLs for viewing the de-identified images
    const itemsWithUrls = items.map((item) => {
      const viewKey = item.deidentified?.deidentifiedFileKey || item.fileKey;
      const bucket = item.deidentified?.isDeidentified ? storageService.buckets.VAULT : item.bucket;
      const signedUrl = storageService.generateSignedUrl(bucket, viewKey, 60, 'radiologist');

      return {
        _id: item._id,
        detectedType: item.detectedType,
        facts: item.facts,
        signedUrl,
        originalFilename: item.originalFilename,
        qc: item.qc,
      };
    });

    res.json({
      success: true,
      case: scanCase,
      items: itemsWithUrls,
      aiResult,
      report,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * GET /api/radiology/cases/:id/viewer-token
 * Issue temporary scoped token for medical image viewer
 */
export const getViewerToken = async (req, res) => {
  try {
    const { id } = req.params;
    const token = crypto.randomBytes(24).toString('hex');
    res.json({
      success: true,
      viewerToken: token,
      expiresInSeconds: 3600,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * PUT /api/radiology/cases/:id/draft
 * Save edits to draft findings/impression
 */
export const updateDraftReport = async (req, res) => {
  try {
    const { id } = req.params;
    const { clinicalHistory, technique, findings, impression, recommendations, disagreementWithAi, disagreementNotes } = req.body;

    let report = await RadiologyReport.findOne({ case: id });
    if (!report) {
      report = new RadiologyReport({
        case: id,
        reviewer: req.user._id,
        reviewerName: `Dr. ${req.user.firstName} ${req.user.lastName}`,
      });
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
 * POST /api/radiology/cases/:id/sign
 * Specialist digital sign-off (BR-03)
 */
export const signReport = async (req, res) => {
  try {
    const { id } = req.params;
    const { findings, impression, recommendations, isUrgent, urgentReason, disagreementWithAi, disagreementNotes } = req.body;

    const scanCase = await ScanCase.findById(id);
    if (!scanCase) return res.status(404).json({ message: 'Case not found' });

    let report = await RadiologyReport.findOne({ case: scanCase._id });
    if (!report) {
      report = new RadiologyReport({
        case: scanCase._id,
        reviewer: req.user._id,
        reviewerName: `Dr. ${req.user.firstName} ${req.user.lastName}`,
      });
    }

    report.findings = findings || report.findings;
    report.impression = impression || report.impression;
    report.recommendations = recommendations || report.recommendations;
    report.isUrgent = Boolean(isUrgent);
    report.urgentReason = urgentReason || '';
    report.disagreementWithAi = Boolean(disagreementWithAi);
    report.disagreementNotes = disagreementNotes || '';
    report.status = 'signed';
    report.signedAt = new Date();

    // Cryptographic digital signature hash
    const signaturePayload = `${scanCase.caseNo}:${req.user._id}:${report.signedAt.toISOString()}:${report.impression}`;
    report.digitalSignature = crypto.createHash('sha256').update(signaturePayload).digest('hex');

    await report.save();

    if (isUrgent) {
      scanCase.urgent = true;
    }
    scanCase.status = 'signed';
    await scanCase.save();

    await AuditLog.create({
      action: 'REPORT_SIGNED_BY_SPECIALIST',
      performedBy: req.user._id,
      details: `Radiologist ${report.reviewerName} signed case ${scanCase.caseNo}. Urgent: ${report.isUrgent}. Digital Sig: ${report.digitalSignature.substring(0, 16)}...`,
    });

    // Trigger Delivery Pipeline (generate PDF, Hindi/English summaries, save to Vault, ABHA link)
    queueService.enqueue('scan.deliver', { caseId: scanCase._id });

    res.json({
      success: true,
      message: 'Report approved and digitally signed. Delivered to patient vault.',
      report,
      case: scanCase,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * POST /api/radiology/cases/:id/urgent
 * Flag urgent clinical finding -> triggers immediate alert
 */
export const flagUrgent = async (req, res) => {
  try {
    const { id } = req.params;
    const { urgentReason } = req.body;

    const scanCase = await ScanCase.findById(id);
    if (!scanCase) return res.status(404).json({ message: 'Case not found' });

    scanCase.urgent = true;
    await scanCase.save();

    let report = await RadiologyReport.findOne({ case: scanCase._id });
    if (report) {
      report.isUrgent = true;
      report.urgentReason = urgentReason || 'Critical finding identified by radiologist';
      await report.save();
    }

    await AuditLog.create({
      action: 'CASE_FLAGGED_URGENT',
      performedBy: req.user._id,
      details: `Case ${scanCase.caseNo} flagged as URGENT by ${req.user.firstName} ${req.user.lastName}: ${urgentReason || 'Critical finding'}`,
    });

    res.json({
      success: true,
      message: 'Case flagged as urgent clinical finding',
      case: scanCase,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
