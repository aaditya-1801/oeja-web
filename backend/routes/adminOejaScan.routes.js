import express from 'express';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import {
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

// Admin-only protection
router.use(protect);
router.use(authorizeRoles('Admin'));

// AI Services Registry
router.get('/ai-services', getAiServices);
router.post('/ai-services', registerAiService);
router.put('/ai-services/:code', updateAiService);
router.post('/ai-services/:code/test', runContractTest);
router.post('/ai-services/:code/activate', activateAiService);
router.post('/ai-services/:code/disable', disableAiService);

// Routing Rules
router.get('/routing-rules', getRoutingRules);
router.post('/routing-rules', createRoutingRule);
router.put('/routing-rules/:id', updateRoutingRule);
router.delete('/routing-rules/:id', deleteRoutingRule);

// Unroutable Queue & Overrides
router.get('/scan/unroutable', getUnroutableQueue);
router.post('/scan/cases/:id/route', adminOverrideRoute);

// AI Run Logs & Metrics
router.get('/scan/runs', getAiRunLogs);

export default router;
