import express from 'express';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import {
  getOpsOverview,
  searchScanCases,
  reassignCaseRadiologist,
  opsRefundCase,
  getScanConfigAdmin,
  updateScanConfigAdmin,
  triggerLifecycleWorkers,
  getOpsTasks,
  resolveOpsTask,
  getClinicalLeadQueue,
  reviewMajorDifferenceClinicalLead,
  listRadiologists,
  upsertRadiologistProfile,
  listSpotChecks,
  sampleWeeklySpotChecks,
  reviewSpotCheck,
  listComplaintsAdmin,
  updateComplaintAdmin,
  breakGlassIdentityLookup,
  getScanAuditLogs,
  listResearchDatasets,
  exportResearchDataset,
  // Legacy / Future-AI isolated handlers
  getAiServices,
  registerAiService,
  updateAiService,
  runContractTest,
  activateAiService,
  disableAiService,
  getRoutingRules,
  createRoutingRule,
  updateRoutingRule,
  deleteRoutingRule,
  getUnroutableQueue,
  adminOverrideRoute,
  getAiRunLogs,
} from '../controllers/adminOejaScan.controller.js';

const router = express.Router();

router.use(protect);

// Research Copy (Copy 3 ONLY) endpoints — accessible by Researcher or Admin (NEVER exposes Copy 1 / Identity Vault)
router.get('/scan/research/datasets', authorizeRoles('Researcher', 'Admin'), listResearchDatasets);
router.post('/scan/research/export', authorizeRoles('Researcher', 'Admin'), exportResearchDataset);

// Clinical Lead Major-Difference Review — accessible by Doctor (Clinical Lead) or Admin
router.get('/scan/clinical-lead/queue', authorizeRoles('Doctor', 'Admin'), getClinicalLeadQueue);
router.post('/scan/clinical-lead/:caseId/review', authorizeRoles('Doctor', 'Admin'), reviewMajorDifferenceClinicalLead);

// All remaining Ops, QA, Compliance, Break-Glass, Audit & Legacy AI routes are strictly Admin-only
router.use(authorizeRoles('Admin'));

// Ops Dashboard, Case Search, Re-assign, Refund, Config & Lifecycle Workers
router.get('/scan/overview', getOpsOverview);
router.get('/scan/cases', searchScanCases);
router.post('/scan/cases/:id/reassign', reassignCaseRadiologist);
router.post('/scan/cases/:id/refund', opsRefundCase);
router.get('/scan/config', getScanConfigAdmin);
router.put('/scan/config', updateScanConfigAdmin);
router.post('/scan/lifecycle/run', triggerLifecycleWorkers);

// Ops Tasks (Centre Viewer-Only Links, Mismatch Escalations, SLA Alerts)
router.get('/scan/ops-tasks', getOpsTasks);
router.put('/scan/ops-tasks/:id', resolveOpsTask);

// Partner Radiologist Verification (Step 8)
router.get('/scan/radiologists', listRadiologists);
router.post('/scan/radiologists', upsertRadiologistProfile);

// Weekly QA Spot-Checks (Step 11)
router.get('/scan/spot-checks', listSpotChecks);
router.post('/scan/spot-checks/sample', sampleWeeklySpotChecks);
router.put('/scan/spot-checks/:id/review', reviewSpotCheck);

// Complaints, Grievance Officer & CERT-In 6-Hour Tracker (Step 11)
router.get('/scan/complaints', listComplaintsAdmin);
router.put('/scan/complaints/:id', updateComplaintAdmin);

// Break-Glass Identity Vault Lookup & Append-Only Audit Logs (Steps 5, 7, 11)
router.post('/scan/identity-vault/lookup', breakGlassIdentityLookup);
router.get('/scan/audit-logs', getScanAuditLogs);

// Isolated Legacy / Future-AI Registry Routes (Out of Scope in v1.0 Clinical Flow)
router.get('/ai-services', getAiServices);
router.post('/ai-services', registerAiService);
router.put('/ai-services/:code', updateAiService);
router.post('/ai-services/:code/test', runContractTest);
router.post('/ai-services/:code/activate', activateAiService);
router.post('/ai-services/:code/disable', disableAiService);
router.get('/routing-rules', getRoutingRules);
router.post('/routing-rules', createRoutingRule);
router.put('/routing-rules/:id', updateRoutingRule);
router.delete('/routing-rules/:id', deleteRoutingRule);
router.get('/scan/unroutable', getUnroutableQueue);
router.post('/scan/cases/:id/route', adminOverrideRoute);
router.get('/scan/runs', getAiRunLogs);

export default router;
