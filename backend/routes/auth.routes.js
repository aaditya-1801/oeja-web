import express from 'express';
import { 
  registerUser, 
  loginUser, 
  registerDoctor, 
  registerPartner 
} from '../controllers/auth.controller.js';
import { registerHelper } from '../controllers/helperAuth.controller.js';
import { loadRegistrationProof, requireRegistrationEmail } from '../src/modules/auth/emailVerification.js';
import { helperUploadCapacity, parseHelperVerificationUpload } from '../middleware/privateUpload.middleware.js';
import upload, { cleanupUploadedFilesOnFailure, handleMulterError, registrationUpload } from '../middleware/upload.middleware.js';
import { validateRequest } from '../middleware/validate.middleware.js';
import { registerSchema } from '../validations/auth.validation.js';
import { helperRegistrationSchema } from '../validations/helper.validation.js';

import { authRateLimit } from '../middleware/rateLimit.middleware.js';

const router = express.Router();

router.post('/register', authRateLimit, loadRegistrationProof('patient'), validateRequest(registerSchema), requireRegistrationEmail('email'), registerUser);
router.post('/login', authRateLimit, loginUser);
router.post('/refresh', authRateLimit, (_req, res) => {
  res.status(401).json({ code: 'EMAIL_LOGIN_REQUIRED', message: 'Sign in again with email verification.' });
});

// Rekha Helpers have a separate registration path and profile model. Do not
// add Helper to the shared Patient registration form.
router.post(
  '/register-helper',
  authRateLimit,
  loadRegistrationProof('helper'),
  helperUploadCapacity,
  parseHelperVerificationUpload,
  validateRequest(helperRegistrationSchema),
  requireRegistrationEmail('email'),
  registerHelper,
);

// Doctor registration with document uploads
router.post(
  '/register-doctor',
  authRateLimit,
  loadRegistrationProof('doctor'),
  registrationUpload.fields([
    { name: 'medicalLicense', maxCount: 1 },
    { name: 'degreeCertificate', maxCount: 1 },
    { name: 'governmentIdProof', maxCount: 1 }
  ]),
  cleanupUploadedFilesOnFailure,
  requireRegistrationEmail('email'),
  registerDoctor,
  handleMulterError
);

// Partner registration with document uploads
router.post(
  '/register-partner',
  authRateLimit,
  loadRegistrationProof('partner'),
  registrationUpload.fields([
    { name: 'governmentIdProof', maxCount: 1 },
    { name: 'medicalRegistrationCert', maxCount: 1 }
  ]),
  cleanupUploadedFilesOnFailure,
  requireRegistrationEmail('contactEmail'),
  registerPartner,
  handleMulterError
);

export default router;
