import express from 'express';
import {
  getRunInput,
  postRunResult,
  mockXrayChestEndpoint,
  mockMriBrainEndpoint,
  mockGenericEndpoint,
} from '../controllers/aiCallback.controller.js';

const router = express.Router();

// AI Service Contract Endpoints
router.get('/v1/runs/:runId/input', getRunInput);
router.post('/v1/runs/:runId/result', postRunResult);

// Mock AI Service Endpoints (for mock execution mode)
router.post('/mock/xray-chest', mockXrayChestEndpoint);
router.post('/mock/mri-brain', mockMriBrainEndpoint);
router.post('/mock/generic', mockGenericEndpoint);

export default router;
