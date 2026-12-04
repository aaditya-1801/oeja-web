import express from 'express';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import {
  approveAndDecryptFetchM3,
  confirmAbhaLinkM1,
  getAbdmStatus,
  handleAbdmHipDataRequestWebhook,
  handleAbdmHiuTransferWebhook,
  registerRecordM2,
  requestHospitalFetchM3,
  simulateHipShareM2,
  startAbhaLinkM1,
  updateAbhaAutoSharePreferences,
} from '../controllers/abdm.controller.js';

const router = express.Router();

// Patient-controlled ABHA / ABDM M1, M2, M3 endpoints
router.get('/status', protect, authorizeRoles('Patient'), getAbdmStatus);
router.put('/preferences', protect, authorizeRoles('Patient'), updateAbhaAutoSharePreferences);

// M1: Link ABHA
router.post('/m1/init', protect, authorizeRoles('Patient'), startAbhaLinkM1);
router.post('/m1/verify', protect, authorizeRoles('Patient'), confirmAbhaLinkM1);

// M2: HIP — Register CareContext & Share Encrypted Records
router.post('/m2/register/:recordId', protect, authorizeRoles('Patient'), registerRecordM2);
router.post('/m2/share', protect, authorizeRoles('Patient'), simulateHipShareM2);

// M3: HIU — Fetch External Hospital Records into Vault
router.post('/m3/fetch', protect, authorizeRoles('Patient'), requestHospitalFetchM3);
router.post('/m3/fetch/:requestId/approve', protect, authorizeRoles('Patient'), approveAndDecryptFetchM3);

// ABDM Sandbox Gateway Callbacks (HIP & HIU)
router.post('/v0.5/health-information/hip/request', handleAbdmHipDataRequestWebhook);
router.post('/v0.5/health-information/transfer', handleAbdmHiuTransferWebhook);

export default router;
