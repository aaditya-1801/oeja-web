import express from 'express';
import { authenticate, loadProfile } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { actingFor, requirePermission } from '../middleware/family.middleware.js';
import { ConsentServiceError } from '../services/consent.service.js';
import {
  getConsentVersionHandler,
  listConsentsHandler,
  recordConsentHandler,
  withdrawConsentHandler,
} from '../controllers/consent.controller.js';

const router = express.Router();

const patientOnly = [authenticate, loadProfile, authorizeRoles('Patient')];

// Fetch active EN/HI legal wording for a given consent type.
router.get('/versions', ...patientOnly, getConsentVersionHandler);

// List consent statuses for self or X-Acting-For profile (requires viewRecords).
router.get('/', ...patientOnly, actingFor, requirePermission('viewRecords'), listConsentsHandler);

// Append an immutable consent receipt (requires manageProfile when acting for a Linked Adult).
router.post('/', ...patientOnly, actingFor, requirePermission('manageProfile'), recordConsentHandler);

// Withdraw an active consent without deleting historical proof (requires manageProfile).
router.post(
  '/:type/withdraw',
  ...patientOnly,
  actingFor,
  requirePermission('manageProfile'),
  withdrawConsentHandler
);

// Route-scoped error mapping for deterministic 400/404/409 consent errors.
router.use((error, req, res, next) => {
  if (error instanceof ConsentServiceError) {
    return res.status(error.statusCode).json({
      code: error.code,
      message: error.message,
    });
  }
  return next(error);
});

export default router;
