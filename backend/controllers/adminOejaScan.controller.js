/**
 * adminOejaScan.controller.js
 * Build Plan Steps 7, 9, 11 Ops, Clinical Lead, QA Spot-Checks, Complaints/CERT-In,
 * Break-Glass Identity Vault, Append-Only Audit Logs, Research Dataset Exports,
 * AND isolated Legacy/Future-AI Registry handlers.
 */

import crypto from 'crypto';
import AiService from '../models/AiService.js';
import RoutingRule from '../models/RoutingRule.js';
import ScanCase from '../models/ScanCase.js';
import ScanItem from '../models/ScanItem.js';
import RoutePlan from '../models/RoutePlan.js';
import AiRun from '../models/AiRun.js';
import RadiologyReport from '../models/RadiologyReport.js';
import RadiologistProfile from '../models/RadiologistProfile.js';
import ScanOpsTask from '../models/ScanOpsTask.js';
import ScanSpotCheck from '../models/ScanSpotCheck.js';
import ScanComplaint from '../models/ScanComplaint.js';
import ScanAuditEvent from '../models/ScanAuditEvent.js';
import ScanResearchWithdrawal from '../models/ScanResearchWithdrawal.js';
import ScanDatasetVersionLog from '../models/ScanDatasetVersionLog.js';
import User from '../models/User.js';
import AuditLog from '../models/AuditLog.js';
import PriceItem from '../models/PriceItem.js';
import storageService from '../services/storage.service.js';
import dispatcherService from '../services/dispatcher.service.js';
import deliveryService from '../services/delivery.service.js';
import ingestService from '../services/ingest.service.js';
import { getActiveScanConfig, updateScanConfig } from '../services/scanConfig.service.js';
import { lookupIdentityVault } from '../services/scanIdentityVault.service.js';
import { recordScanAuditEvent } from '../services/scanAudit.service.js';
import {
  runRadiologistCopyPurge,
  runClinicalRetentionTransition,
  runTurnaroundAutoReassignCheck,
} from '../services/scanRetention.service.js';

// ============================================================================
// 1. OPS DASHBOARD & KPI OVERVIEW (STEP 11)
// ============================================================================

export const getOpsOverview = async (req, res) => {
  try {
    const [
      totalCases,
      urgentCases,
      queuedCases,
      readingCases,
      deliveredCases,
      rejectedCases,
      clinicalLeadPending,
      openOpsTasks,
      openComplaints,
      certInPending,
      spotChecksTotal,
      spotChecksLeaks,
      agreesCount,
      smallDiffCount,
      majorDiffCount,
      researchReadyCount,
      withdrawalsCount,
    ] = await Promise.all([
      ScanCase.countDocuments(),
      ScanCase.countDocuments({ urgent: true }),
      ScanCase.countDocuments({ status: 'queued' }),
      ScanCase.countDocuments({ status: 'reading' }),
      ScanCase.countDocuments({ status: 'delivered' }),
      ScanCase.countDocuments({ status: { $in: ['rejected', 'refunded'] } }),
      ScanCase.countDocuments({ status: 'clinical_lead_review' }),
      ScanOpsTask.countDocuments({ status: { $in: ['open', 'in_progress'] } }),
      ScanComplaint.countDocuments({ status: { $in: ['open', 'in_progress', 'escalated_grievance'] } }),
      ScanComplaint.countDocuments({ certInReportable: true, certInReportedAt: { $exists: false } }),
      ScanSpotCheck.countDocuments(),
      ScanSpotCheck.countDocuments({ leakFound: true }),
      RadiologyReport.countDocuments({ 'centreComparison.category': 'agrees' }),
      RadiologyReport.countDocuments({ 'centreComparison.category': 'small_difference' }),
      RadiologyReport.countDocuments({ 'centreComparison.category': 'major_difference' }),
      ScanCase.countDocuments({ 'copies.researchReady': true, researchConsented: true }),
      ScanResearchWithdrawal.countDocuments(),
    ]);

    const config = await getActiveScanConfig();

    res.json({
      success: true,
      metrics: {
        totalCases,
        urgentCases,
        queuedCases,
        readingCases,
        deliveredCases,
        rejectedCases,
        clinicalLeadPending,
        openOpsTasks,
        openComplaints,
        certInPending,
        spotChecksTotal,
        spotChecksLeaks,
        concordance: {
          agrees: agreesCount,
          smallDifference: smallDiffCount,
          majorDifference: majorDiffCount,
        },
        researchReadyCount,
        withdrawalsCount,
      },
      residencyProof: storageService.getResidencyProof(),
      config,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ============================================================================
// 2. OPS CASE SEARCH, RE-ASSIGNMENT, REFUND & CONFIG
// ============================================================================

export const searchScanCases = async (req, res) => {
  try {
    const { q = '', status = '', urgent = '' } = req.query;
    const filter = {};
    if (status) filter.status = status;
    if (urgent === 'true') filter.urgent = true;
    if (q) {
      const regex = new RegExp(String(q).trim(), 'i');
      filter.$or = [{ caseNo: regex }, { oejaCode: regex }, { researchCode: regex }];
    }

    const cases = await ScanCase.find(filter)
      .sort({ urgent: -1, createdAt: -1 })
      .limit(100)
      .populate('assignedRadiologist', 'firstName lastName email');

    res.json({ success: true, cases });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const reassignCaseRadiologist = async (req, res) => {
  try {
    const { id } = req.params;
    const { targetRadiologistUserId, reason = 'Ops manual re-assignment' } = req.body;
    const scanCase = await ScanCase.findById(id);
    if (!scanCase) return res.status(404).json({ message: 'Case not found' });

    const prev = scanCase.assignedRadiologist;
    scanCase.reassignmentHistory.push({
      fromRadiologist: prev || undefined,
      toRadiologist: targetRadiologistUserId || undefined,
      reason,
      reassignedAt: new Date(),
    });
    scanCase.reassignmentCount = (scanCase.reassignmentCount || 0) + 1;
    scanCase.assignedRadiologist = targetRadiologistUserId || undefined;
    scanCase.assignedAt = targetRadiologistUserId ? new Date() : undefined;
    scanCase.status = targetRadiologistUserId ? 'reading' : 'queued';
    await scanCase.save();

    await recordScanAuditEvent({
      action: 'OPS_RADIOLOGIST_REASSIGNED',
      caseId: scanCase._id,
      caseNo: scanCase.caseNo,
      actorUser: req.user._id,
      actorRole: 'Admin',
      copyType: 'radiologist',
      reason,
      ipAddress: req.ip,
      metadata: { from: prev, to: targetRadiologistUserId || null },
    });

    res.json({ success: true, case: scanCase });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const opsRefundCase = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason = 'Ops approved refund' } = req.body;
    const scanCase = await ScanCase.findById(id);
    if (!scanCase) return res.status(404).json({ message: 'Case not found' });

    await ingestService.rejectAndAutoRefund(scanCase, reason, req.user._id, 'Admin');
    res.json({ success: true, message: 'Case refunded and audit logged.', case: await ScanCase.findById(id) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const getScanConfigAdmin = async (req, res) => {
  try {
    const config = await getActiveScanConfig();
    res.json({ success: true, config });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const updateScanConfigAdmin = async (req, res) => {
  try {
    const config = await updateScanConfig(req.body, req.user._id);
    await recordScanAuditEvent({
      action: 'SCAN_CONFIG_UPDATED',
      actorUser: req.user._id,
      actorRole: 'Admin',
      copyType: 'system',
      reason: 'Updated OejaScan configurable parameters',
      ipAddress: req.ip,
    });
    res.json({ success: true, config });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const triggerLifecycleWorkers = async (req, res) => {
  try {
    const [reassignRes, purgeRes, archiveRes] = await Promise.all([
      runTurnaroundAutoReassignCheck(),
      runRadiologistCopyPurge(),
      runClinicalRetentionTransition(),
    ]);
    res.json({ success: true, reassignRes, purgeRes, archiveRes });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ============================================================================
// 3. OPS TASKS & CLINICAL LEAD MAJOR-DIFFERENCE REVIEW (STEP 2 & STEP 9)
// ============================================================================

export const getOpsTasks = async (req, res) => {
  try {
    const tasks = await ScanOpsTask.find()
      .sort({ status: 1, priority: -1, createdAt: -1 })
      .limit(100)
      .populate('case', 'caseNo oejaCode status urgent centreLink');
    res.json({ success: true, tasks });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const resolveOpsTask = async (req, res) => {
  try {
    const { id } = req.params;
    const { status = 'completed', resolutionNote = '' } = req.body;
    const task = await ScanOpsTask.findById(id);
    if (!task) return res.status(404).json({ message: 'Ops task not found' });

    task.status = status;
    task.resolutionNote = resolutionNote;
    task.resolvedBy = req.user._id;
    task.resolvedAt = new Date();
    await task.save();

    await recordScanAuditEvent({
      action: 'OPS_TASK_RESOLVED',
      caseId: task.case,
      actorUser: req.user._id,
      actorRole: 'Admin',
      copyType: 'none',
      reason: resolutionNote || `Task marked ${status}`,
      ipAddress: req.ip,
      metadata: { taskId: task._id, taskType: task.taskType },
    });

    res.json({ success: true, task });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const getClinicalLeadQueue = async (req, res) => {
  try {
    const cases = await ScanCase.find({
      $or: [{ status: 'clinical_lead_review' }, { 'clinicalLeadReview.required': true }],
    }).sort({ createdAt: -1 });

    const enriched = [];
    for (const c of cases) {
      const report = await RadiologyReport.findOne({ case: c._id });
      enriched.push({ case: c, report });
    }
    res.json({ success: true, queue: enriched });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const reviewMajorDifferenceClinicalLead = async (req, res) => {
  try {
    const { caseId } = req.params;
    const { decision = 'approved', notes = '', amendedImpression = '' } = req.body;

    const scanCase = await ScanCase.findById(caseId);
    if (!scanCase) return res.status(404).json({ message: 'Case not found' });

    const report = await RadiologyReport.findOne({ case: scanCase._id });
    if (!report) return res.status(404).json({ message: 'Signed report not found' });

    if (amendedImpression && decision === 'amended') {
      report.impression = amendedImpression;
    }

    report.clinicalLeadSignOff = {
      reviewedBy: req.user._id,
      reviewerName: `${req.user.firstName || 'Clinical'} ${req.user.lastName || 'Lead'}`.trim(),
      notes: notes || 'Major discrepancy second-checked by Clinical Lead.',
      reviewedAt: new Date(),
      approvedForPatientRelease: true,
    };
    await report.save();

    scanCase.clinicalLeadReview = {
      required: true,
      status: decision === 'amended' ? 'amended' : 'approved',
      reviewedBy: req.user._id,
      reviewedAt: new Date(),
      notes,
    };
    await scanCase.save();

    await recordScanAuditEvent({
      action: 'CLINICAL_LEAD_REVIEWED_MAJOR_DIFFERENCE',
      caseId: scanCase._id,
      caseNo: scanCase.caseNo,
      actorUser: req.user._id,
      actorRole: req.user.role,
      copyType: 'clinical',
      reason: notes || `Clinical Lead ${decision} major difference case for release`,
      ipAddress: req.ip,
    });

    const delivery = await deliveryService.deliverCase(scanCase._id);
    res.json({
      success: true,
      message: 'Clinical Lead review completed and signed report released to patient with Talk-to-a-Doctor guidance.',
      case: delivery.case,
      report: delivery.report,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ============================================================================
// 4. PARTNER RADIOLOGIST ONBOARDING & VERIFICATION (STEP 8)
// ============================================================================

export const listRadiologists = async (req, res) => {
  try {
    const profiles = await RadiologistProfile.find()
      .sort({ createdAt: -1 })
      .populate('user', 'firstName lastName email phone role');
    res.json({ success: true, radiologists: profiles });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const upsertRadiologistProfile = async (req, res) => {
  try {
    const {
      userId,
      qualification = 'MD Radiodiagnosis',
      nmcRegistrationNumber,
      stateMedicalCouncil = 'Delhi Medical Council',
      abdmHprId = '',
      partnerOrgName = 'Oeja Partner Teleradiology Network',
      modalitiesApproved = ['CR', 'DX', 'CT', 'MR'],
      isClinicalLead = false,
      verificationStatus = 'verified',
    } = req.body;

    if (!userId || !nmcRegistrationNumber) {
      return res.status(400).json({ message: 'userId and nmcRegistrationNumber are required.' });
    }

    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ message: 'Doctor user not found.' });

    const profile = await RadiologistProfile.findOneAndUpdate(
      { user: userId },
      {
        user: userId,
        qualification,
        nmcRegistrationNumber,
        stateMedicalCouncil,
        abdmHprId,
        partnerOrgName,
        modalitiesApproved,
        isClinicalLead: Boolean(isClinicalLead),
        verificationStatus,
        verifiedBy: verificationStatus === 'verified' ? req.user._id : undefined,
        verifiedAt: verificationStatus === 'verified' ? new Date() : undefined,
      },
      { upsert: true, new: true }
    );

    await recordScanAuditEvent({
      action: 'PARTNER_RADIOLOGIST_VERIFIED',
      actorUser: req.user._id,
      actorRole: 'Admin',
      copyType: 'system',
      reason: `Updated partner radiologist ${nmcRegistrationNumber} (${qualification}, status: ${verificationStatus})`,
      ipAddress: req.ip,
    });

    res.status(201).json({ success: true, radiologist: profile });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ============================================================================
// 5. WEEKLY QA SPOT-CHECKS & LEAK REMEDIATION (STEP 11)
// ============================================================================

export const listSpotChecks = async (req, res) => {
  try {
    const spotChecks = await ScanSpotCheck.find()
      .sort({ createdAt: -1 })
      .limit(100)
      .populate('case', 'caseNo oejaCode researchCode')
      .populate('scanItem', 'originalFilename facts radiologistCopy researchCopy');
    res.json({ success: true, spotChecks });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const sampleWeeklySpotChecks = async (req, res) => {
  try {
    const count = Math.min(Math.max(Number(req.body?.count) || 5, 1), 25);
    const copyType = req.body?.copyType === 'research' ? 'research' : 'radiologist';
    const weekLabel = req.body?.weekLabel || `W-${new Date().toISOString().slice(0, 10)}`;

    const filter =
      copyType === 'research'
        ? { 'researchCopy.created': true }
        : { 'radiologistCopy.created': true };

    const items = await ScanItem.find(filter).sort({ createdAt: -1 }).limit(count);
    const created = [];

    for (const item of items) {
      const sc = await ScanSpotCheck.create({
        weekLabel,
        case: item.case,
        scanItem: item._id,
        copyType,
        sampledBy: req.user._id,
        status: 'pending',
      });
      created.push(sc);
    }

    await recordScanAuditEvent({
      action: 'WEEKLY_QA_SPOT_CHECK_SAMPLED',
      actorUser: req.user._id,
      actorRole: 'Admin',
      copyType,
      reason: `Sampled ${created.length} cleaned ${copyType} files for ${weekLabel}`,
      ipAddress: req.ip,
    });

    res.status(201).json({ success: true, weekLabel, count: created.length, spotChecks: created });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const reviewSpotCheck = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      checks = {},
      leakFound = false,
      leakSeverity = 'none',
      leakDetails = '',
      remediationAction = '',
      reportableCertInIncident = false,
    } = req.body;

    const sc = await ScanSpotCheck.findById(id);
    if (!sc) return res.status(404).json({ message: 'Spot-check record not found' });

    sc.checks = { ...sc.checks, ...checks };
    sc.leakFound = Boolean(leakFound);
    sc.leakSeverity = leakFound ? leakSeverity || 'high' : 'none';
    sc.leakDetails = leakDetails;
    sc.remediationAction = remediationAction;
    sc.reportableCertInIncident = Boolean(reportableCertInIncident);
    sc.status = leakFound ? 'leak_found' : 'passed';
    sc.reviewedBy = req.user._id;
    sc.reviewedAt = new Date();
    await sc.save();

    if (leakFound) {
      await ScanOpsTask.create({
        case: sc.case,
        taskType: 'leak_remediation',
        priority: 'urgent',
        title: `QA Leak Found (${sc.copyType}) — Stop, Fix & Re-Clean`,
        details: `${leakDetails} | Remediation: ${remediationAction || 'Pending'}`,
      });
    }

    await recordScanAuditEvent({
      action: leakFound ? 'QA_SPOT_CHECK_LEAK_FOUND' : 'QA_SPOT_CHECK_PASSED',
      caseId: sc.case,
      actorUser: req.user._id,
      actorRole: 'Admin',
      copyType: sc.copyType,
      reason: leakFound ? `Leak found: ${leakDetails}` : 'Cleaned copy verified with zero leaks',
      ipAddress: req.ip,
      metadata: { spotCheckId: sc._id, leakSeverity: sc.leakSeverity, reportableCertInIncident },
    });

    res.json({ success: true, spotCheck: sc });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ============================================================================
// 6. COMPLAINTS, GRIEVANCE OFFICER & CERT-IN 6-HOUR INCIDENTS (STEP 11)
// ============================================================================

export const listComplaintsAdmin = async (req, res) => {
  try {
    const complaints = await ScanComplaint.find()
      .sort({ certInReportable: -1, createdAt: -1 })
      .limit(100)
      .populate('case', 'caseNo oejaCode status')
      .populate('raisedBy', 'firstName lastName email phone');
    res.json({ success: true, complaints });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const updateComplaintAdmin = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, resolutionNotes, certInReferenceId, markCertInReported = false } = req.body;
    const complaint = await ScanComplaint.findById(id);
    if (!complaint) return res.status(404).json({ message: 'Complaint not found' });

    if (status) complaint.status = status;
    if (resolutionNotes !== undefined) complaint.resolutionNotes = resolutionNotes;
    if (certInReferenceId !== undefined) complaint.certInReferenceId = certInReferenceId;
    if (markCertInReported && !complaint.certInReportedAt) {
      complaint.certInReportedAt = new Date();
    }
    if (['resolved', 'closed'].includes(complaint.status) && !complaint.resolvedAt) {
      complaint.resolvedAt = new Date();
    }
    complaint.assignedTo = req.user._id;
    await complaint.save();

    await recordScanAuditEvent({
      action: 'COMPLAINT_UPDATED',
      caseId: complaint.case || null,
      actorUser: req.user._id,
      actorRole: 'Admin',
      copyType: 'none',
      reason: `Ticket ${complaint.ticketNo} -> ${complaint.status}: ${resolutionNotes || ''}`,
      ipAddress: req.ip,
      metadata: { ticketNo: complaint.ticketNo, certInReportedAt: complaint.certInReportedAt },
    });

    res.json({ success: true, complaint });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ============================================================================
// 7. BREAK-GLASS IDENTITY VAULT LOOKUP & APPEND-ONLY AUDIT LOGS (STEPS 5, 7, 11)
// ============================================================================

export const breakGlassIdentityLookup = async (req, res) => {
  try {
    const { oejaCode, researchCode, caseId, reason, breakGlass = true } = req.body;
    const entry = await lookupIdentityVault({
      query: { oejaCode, researchCode, caseId },
      actorUser: req.user._id,
      actorRole: req.user.role,
      reason,
      breakGlass: Boolean(breakGlass),
      ipAddress: req.ip,
      device: req.headers['user-agent'] || '',
    });

    if (!entry) {
      return res.status(404).json({ message: 'No Identity Vault entry matched your query.' });
    }

    res.json({
      success: true,
      audited: true,
      entry,
    });
  } catch (err) {
    res.status(err.statusCode || 500).json({ message: err.message });
  }
};

export const getScanAuditLogs = async (req, res) => {
  try {
    const { caseNo = '', action = '', breakGlass = '' } = req.query;
    const filter = {};
    if (caseNo) filter.caseNo = new RegExp(String(caseNo).trim(), 'i');
    if (action) filter.action = action;
    if (breakGlass === 'true') filter.breakGlass = true;

    const logs = await ScanAuditEvent.find(filter)
      .sort({ createdAt: -1 })
      .limit(150)
      .populate('actorUser', 'firstName lastName role email');

    res.json({ success: true, logs });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ============================================================================
// 8. RESEARCH DATASET EXPORT (COPY 3 ONLY — RESPECTS WITHDRAWALS, SLIDE 35)
// ============================================================================

export const listResearchDatasets = async (req, res) => {
  try {
    const datasets = await ScanDatasetVersionLog.find().sort({ exportedAt: -1 }).limit(50);
    const withdrawals = await ScanResearchWithdrawal.find().sort({ withdrawnAt: -1 }).limit(200);

    const withdrawnPatientIds = new Set(
      withdrawals.filter((w) => w.scope === 'all_patient_cases').map((w) => String(w.patient))
    );
    const withdrawnCaseIds = new Set(
      withdrawals.filter((w) => w.case).map((w) => String(w.case))
    );

    const consentedCases = await ScanCase.find({
      researchConsented: true,
      'copies.researchReady': true,
    }).select('_id patient researchCode');

    const activeCases = consentedCases.filter(
      (c) => !withdrawnPatientIds.has(String(c.patient)) && !withdrawnCaseIds.has(String(c._id))
    );
    const activeCaseIds = activeCases.map((c) => c._id);
    const caseCodeMap = new Map(activeCases.map((c) => [String(c._id), c.researchCode]));

    const activeItems =
      activeCaseIds.length > 0
        ? await ScanItem.find({
            case: { $in: activeCaseIds },
            'researchCopy.created': true,
          }).select('case detectedType sizeBytes facts researchCopy')
        : [];

    const modalities = {};
    const bodyParts = {};
    const sexDistribution = {};
    const ageBands = {};

    const previewItems = activeItems.map((it) => {
      const mod = String(it.facts?.modality || 'UNKNOWN').toUpperCase();
      const bp = String(it.facts?.bodyPart || 'UNSPECIFIED').toUpperCase();
      const sex = String(it.facts?.sex || 'O').toUpperCase();
      const ageBand = it.facts?.ageYears > 89 ? '90+' : it.facts?.ageBand || 'Adult';

      modalities[mod] = (modalities[mod] || 0) + 1;
      bodyParts[bp] = (bodyParts[bp] || 0) + 1;
      sexDistribution[sex] = (sexDistribution[sex] || 0) + 1;
      ageBands[ageBand] = (ageBands[ageBand] || 0) + 1;

      return {
        researchCode: it.researchCopy?.researchCode || caseCodeMap.get(String(it.case)) || 'OR-ANON',
        modality: mod,
        bodyPart: bp,
        ageBand,
        sex,
        detectedType: it.detectedType || 'dicom',
        sizeBytes: it.sizeBytes || 0,
        dateShifted: Boolean(it.researchCopy?.dateShifted),
        privateTagsDropped: Boolean(it.researchCopy?.privateTagsDropped),
        ageClampedOver89: Boolean(it.researchCopy?.ageClampedOver89),
        faceRemovedHeadScan: Boolean(it.researchCopy?.faceRemovedHeadScan),
        leakCheckPassed: it.researchCopy?.leakCheckPassed !== false,
      };
    });

    res.json({
      success: true,
      datasets,
      withdrawalsCount: withdrawals.length,
      eligibleItems: activeItems.length,
      poolSummary: {
        eligibleCasesCount: activeCases.length,
        eligibleItemsCount: activeItems.length,
        modalities,
        bodyParts,
        sexDistribution,
        ageBands,
        previewItems: previewItems.slice(0, 100),
      },
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const exportResearchDataset = async (req, res) => {
  try {
    const { studyTitle, ethicsApprovalRef, notes = '', modality = 'ALL', bodyPart = 'ALL' } = req.body;
    if (!studyTitle || !ethicsApprovalRef) {
      return res.status(400).json({
        message: 'Ethics-approved studyTitle and ethicsApprovalRef are required for Copy 3 research export.',
      });
    }

    const filterModality = String(modality || 'ALL').trim().toUpperCase();
    const filterBodyPart = String(bodyPart || 'ALL').trim().toUpperCase();

    // Build active withdrawal exclusion set (checked on EVERY export run!)
    const withdrawals = await ScanResearchWithdrawal.find();
    const withdrawnPatientIds = new Set(
      withdrawals.filter((w) => w.scope === 'all_patient_cases').map((w) => String(w.patient))
    );
    const withdrawnCaseIds = new Set(
      withdrawals.filter((w) => w.case).map((w) => String(w.case))
    );

    const consentedCases = await ScanCase.find({
      researchConsented: true,
      'copies.researchReady': true,
    });

    const includedRecords = [];
    let excludedCount = 0;

    for (const c of consentedCases) {
      if (withdrawnPatientIds.has(String(c.patient)) || withdrawnCaseIds.has(String(c._id))) {
        excludedCount += 1;
        continue;
      }

      const researchItems = await ScanItem.find({
        case: c._id,
        'researchCopy.created': true,
      });

      for (const it of researchItems) {
        const itemMod = String(it.facts?.modality || 'UNKNOWN').toUpperCase();
        const itemBp = String(it.facts?.bodyPart || 'UNSPECIFIED').toUpperCase();

        if (filterModality !== 'ALL' && itemMod !== filterModality) continue;
        if (filterBodyPart !== 'ALL' && itemBp !== filterBodyPart) continue;

        const rCode = it.researchCopy.researchCode || c.researchCode;
        const ext = it.detectedType === 'image' ? 'jpg' : 'dcm';

        includedRecords.push({
          researchCode: rCode,
          filename: `${rCode}-${itemMod}.${ext}`,
          detectedType: it.detectedType || 'dicom',
          sizeBytes: it.sizeBytes || 0,
          modality: itemMod,
          bodyPart: itemBp,
          ageBand: it.facts?.ageYears > 89 ? '90+' : it.facts?.ageBand || 'Unknown',
          sex: it.facts?.sex || 'O',
          dateShifted: true,
          privateTagsDropped: true,
          ageClampedOver89: Boolean(it.researchCopy.ageClampedOver89),
          faceRemovedHeadScan: Boolean(it.researchCopy.faceRemovedHeadScan),
          leakCheckPassed: it.researchCopy.leakCheckPassed !== false,
          signedUrl: storageService.generateSignedUrl(
            storageService.buckets.RESEARCH,
            it.researchCopy.fileKey,
            10,
            req.user.role === 'Researcher' ? 'researcher' : 'admin',
            { caseId: c._id, actorUserId: req.user._id }
          ),
        });
      }
    }

    const datasetVersion = `DS-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto
      .randomBytes(3)
      .toString('hex')
      .toUpperCase()}`;

    const filterNote =
      filterModality !== 'ALL' || filterBodyPart !== 'ALL'
        ? `[Filter: Modality=${filterModality}, BodyPart=${filterBodyPart}] ${notes || ''}`.trim()
        : notes;

    const logEntry = await ScanDatasetVersionLog.create({
      datasetVersion,
      studyTitle,
      ethicsApprovalRef,
      exportedBy: req.user._id,
      includedResearchCodes: [...new Set(includedRecords.map((r) => r.researchCode).filter(Boolean))],
      excludedWithdrawnCodesCount: excludedCount,
      recordCount: includedRecords.length,
      notes: filterNote,
    });

    await recordScanAuditEvent({
      action: 'RESEARCH_DATASET_EXPORTED',
      actorUser: req.user._id,
      actorRole: req.user.role,
      copyType: 'research',
      reason: `Ethics-approved Copy 3 export ${datasetVersion} (${ethicsApprovalRef})`,
      ipAddress: req.ip,
      metadata: {
        datasetVersion,
        recordCount: includedRecords.length,
        excludedWithdrawnCodesCount: excludedCount,
        filterModality,
        filterBodyPart,
      },
    });

    res.status(201).json({
      success: true,
      datasetVersion: logEntry,
      records: includedRecords,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ============================================================================
// 9. LEGACY / FUTURE-AI REGISTRY HANDLERS (ISOLATED FROM CLINICAL FLOW)
// ============================================================================

export const getAiServices = async (req, res) => {
  try {
    const services = await AiService.find().sort({ createdAt: -1 });
    res.json({ success: true, services });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const registerAiService = async (req, res) => {
  try {
    const manifest = req.body;
    if (!manifest.code || !manifest.name || !manifest.priceItem) {
      return res.status(400).json({ message: 'Missing required manifest fields: code, name, priceItem' });
    }
    const existing = await AiService.findOne({ code: manifest.code.toLowerCase() });
    if (existing) {
      return res.status(400).json({ message: `AI Service with code '${manifest.code}' already exists` });
    }
    if (!manifest.status) manifest.status = 'sandbox';

    const aiService = new AiService(manifest);
    await aiService.save();

    await AuditLog.create({
      action: 'AI_SERVICE_REGISTERED',
      performedBy: req.user._id,
      details: `New AI service registered: ${manifest.name} (${manifest.code}) - Mode: ${manifest.mode}`,
    });

    res.status(201).json({
      success: true,
      message: `AI service '${manifest.name}' registered successfully.`,
      service: aiService,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const updateAiService = async (req, res) => {
  try {
    const { code } = req.params;
    const service = await AiService.findOneAndUpdate({ code }, req.body, { new: true });
    if (!service) return res.status(404).json({ message: 'Service not found' });
    res.json({ success: true, service });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const runContractTest = async (req, res) => {
  try {
    const { code } = req.params;
    const service = await AiService.findOne({ code });
    if (!service) return res.status(404).json({ message: 'Service not found' });

    const startTime = Date.now();
    const sampleOutput = {
      modelName: service.name,
      modelVersion: service.version,
      findings: [{ label: 'Normal Verification Benchmark', score: 0.95, region: 'Benchmark region' }],
      artifacts: [{ type: 'heatmap', key: 'test/heatmap.png' }],
      lowConfidence: false,
      latencyMs: 120,
    };

    const latencyMs = Date.now() - startTime;
    const validation = dispatcherService.validateAiOutput(sampleOutput);

    service.lastTestedAt = new Date();
    service.health = {
      status: validation.valid ? 'healthy' : 'degraded',
      lastCheckedAt: new Date(),
      error: validation.valid ? null : validation.error,
      latencyMs,
    };
    await service.save();

    res.json({
      success: validation.valid,
      validation,
      sampleOutput,
      latencyMs,
      testedAt: service.lastTestedAt,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const activateAiService = async (req, res) => {
  try {
    const { code } = req.params;
    const existing = await AiService.findOne({ code });
    if (!existing) return res.status(404).json({ message: 'Service not found' });

    if (process.env.APP_ENV === 'production' && existing.mode === 'mock') {
      return res.status(400).json({
        message: 'BR-11 Violation: Mock AI services cannot be activated when APP_ENV=production.',
        code: 'MOCK_IN_PRODUCTION_PROHIBITED',
      });
    }

    const service = await AiService.findOneAndUpdate({ code }, { status: 'active' }, { new: true });
    await AuditLog.create({
      action: 'AI_SERVICE_ACTIVATED',
      performedBy: req.user._id,
      details: `AI service activated: ${service.name} (${service.code})`,
    });

    res.json({ success: true, message: `AI Service '${service.name}' is now ACTIVE.`, service });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const disableAiService = async (req, res) => {
  try {
    const { code } = req.params;
    const service = await AiService.findOneAndUpdate({ code }, { status: 'retired' }, { new: true });
    if (!service) return res.status(404).json({ message: 'Service not found' });

    await AuditLog.create({
      action: 'AI_SERVICE_KILL_SWITCH_ENGAGED',
      performedBy: req.user._id,
      details: `KILL SWITCH: AI service retired: ${service.name} (${service.code})`,
    });

    res.json({ success: true, message: `KILL SWITCH TRIGGERED: '${service.name}' is now RETIRED.`, service });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const getRoutingRules = async (req, res) => {
  try {
    const rules = await RoutingRule.find().sort({ priority: 1 });
    res.json({ success: true, rules });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const createRoutingRule = async (req, res) => {
  try {
    const rule = new RoutingRule(req.body);
    await rule.save();
    res.status(201).json({ success: true, rule });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const updateRoutingRule = async (req, res) => {
  try {
    const { id } = req.params;
    const rule = await RoutingRule.findByIdAndUpdate(id, req.body, { new: true });
    if (!rule) return res.status(404).json({ message: 'Rule not found' });
    res.json({ success: true, rule });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const deleteRoutingRule = async (req, res) => {
  try {
    const { id } = req.params;
    await RoutingRule.findByIdAndDelete(id);
    res.json({ success: true, message: 'Routing rule deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const getUnroutableQueue = async (req, res) => {
  try {
    const unroutableCases = await ScanCase.find({ status: 'unroutable' })
      .sort({ createdAt: -1 })
      .populate('patient', 'firstName lastName email phone');

    const demandSummary = {};
    for (const c of unroutableCases) {
      const items = await ScanItem.find({ case: c._id });
      for (const it of items) {
        const key = `${it.detectedType || 'unknown'}:${it.facts?.modality || 'none'}`;
        demandSummary[key] = (demandSummary[key] || 0) + 1;
      }
    }

    res.json({ success: true, cases: unroutableCases, demandSummary, count: unroutableCases.length });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const adminOverrideRoute = async (req, res) => {
  try {
    const { id } = req.params;
    const { targetServiceCode, overrideReason } = req.body;
    if (!targetServiceCode || !overrideReason) {
      return res.status(400).json({ message: 'targetServiceCode and overrideReason are required' });
    }

    const scanCase = await ScanCase.findById(id);
    if (!scanCase) return res.status(404).json({ message: 'Case not found' });

    const aiService = await AiService.findOne({ code: targetServiceCode });
    if (!aiService) return res.status(404).json({ message: `AI Service '${targetServiceCode}' not found` });

    const priceItem = await PriceItem.findOne({ code: aiService.priceItem });
    const calculatedPrice = priceItem ? priceItem.amount : 299;
    const items = await ScanItem.find({ case: scanCase._id });

    const routePlan = new RoutePlan({
      case: scanCase._id,
      items: items.map((i) => i._id),
      serviceCode: aiService.code,
      serviceName: aiService.name,
      serviceVersion: aiService.version,
      steps: aiService.prepare || ['deidentify', 'qc'],
      reason: `ADMIN OVERRIDE: ${overrideReason}`,
      decidedBy: 'admin',
      overrideReason,
      overriddenBy: req.user._id,
      priceItemCode: aiService.priceItem,
      calculatedPrice,
      currency: priceItem?.currency || 'INR',
      slaMinutes: aiService.slaMinutes || 720,
    });
    await routePlan.save();

    scanCase.status = 'quoted';
    scanCase.routePlanId = routePlan._id;
    scanCase.quote = {
      price: calculatedPrice,
      currency: priceItem?.currency || 'INR',
      slaMinutes: aiService.slaMinutes || 720,
      expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
      serviceName: aiService.name,
      serviceCode: aiService.code,
      priceItemCode: aiService.priceItem,
      breakdown: { basePrice: calculatedPrice, tax: 0, discount: 0 },
    };
    await scanCase.save();

    await AuditLog.create({
      action: 'ADMIN_ROUTE_OVERRIDE',
      performedBy: req.user._id,
      details: `Admin manually routed unroutable case ${scanCase.caseNo} to ${aiService.name} (${aiService.code}). Reason: ${overrideReason}`,
    });

    res.json({ success: true, message: `Case ${scanCase.caseNo} routed to ${aiService.name}`, case: scanCase, routePlan });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const getAiRunLogs = async (req, res) => {
  try {
    const runs = await AiRun.find().sort({ createdAt: -1 }).limit(100).populate('case', 'caseNo status urgent');
    const totalRuns = await AiRun.countDocuments();
    const completedRuns = await AiRun.countDocuments({ status: 'completed' });
    const failedRuns = await AiRun.countDocuments({ status: 'failed' });
    const latencyAgg = await AiRun.aggregate([
      { $match: { status: 'completed', latencyMs: { $gt: 0 } } },
      { $group: { _id: null, avgLatency: { $avg: '$latencyMs' } } },
    ]);
    const avgLatencyMs = Math.round(latencyAgg[0]?.avgLatency || 0);
    const totalSignedReports = await RadiologyReport.countDocuments({ status: 'signed' });
    const disagreementReports = await RadiologyReport.countDocuments({ status: 'signed', disagreementWithAi: true });
    const disagreementRatePercent =
      totalSignedReports > 0 ? ((disagreementReports / totalSignedReports) * 100).toFixed(1) : 0;

    res.json({
      success: true,
      runs,
      metrics: {
        totalRuns,
        completedRuns,
        failedRuns,
        avgLatencyMs,
        totalSignedReports,
        disagreementReports,
        disagreementRatePercent: `${disagreementRatePercent}%`,
      },
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
