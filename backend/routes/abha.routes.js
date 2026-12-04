import express from 'express';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { validateRequest } from '../middleware/validate.middleware.js';
import { abhaOtpInitRateLimit, abhaOtpConfirmRateLimit } from '../middleware/rateLimit.middleware.js';
import { abhaConsentSchema, abhaVerifyInitSchema, abhaVerifyConfirmSchema } from '../validations/abha.validation.js';
import {
  getAbhaLink,
  postAbhaConsent,
  postAbhaVerifyInit,
  postAbhaVerifyConfirm,
  deleteAbhaLink,
} from '../controllers/abha.controller.js';

// : mounted at /api/abha. Order: authenticate -> authorize -> rate limit -> validate -> controller.
const router = express.Router();
const patientOnly = [protect, authorizeRoles('Patient')];

router.get('/link', ...patientOnly, getAbhaLink);
router.delete('/link', ...patientOnly, deleteAbhaLink);

// [TEMPORARY] Until the consent module exists.
router.post('/consent', ...patientOnly, validateRequest(abhaConsentSchema), postAbhaConsent);

router.post('/verify/init', ...patientOnly, abhaOtpInitRateLimit, validateRequest(abhaVerifyInitSchema), postAbhaVerifyInit);
router.post('/verify/confirm', ...patientOnly, abhaOtpConfirmRateLimit, validateRequest(abhaVerifyConfirmSchema), postAbhaVerifyConfirm);

export default router;
