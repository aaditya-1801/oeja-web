import express from 'express';
import { 
  registerUser, 
  loginUser, 
  registerDoctor, 
  registerPartner 
} from '../controllers/auth.controller.js';
import { registerHelper } from '../controllers/helperAuth.controller.js';
import { refreshAccessToken } from '../controllers/authSession.controller.js';
import { helperUploadCapacity, parseHelperVerificationUpload } from '../middleware/privateUpload.middleware.js';
import upload, { cleanupUploadedFilesOnFailure, handleMulterError } from '../middleware/upload.middleware.js';
import { validateRequest } from '../middleware/validate.middleware.js';
import { registerSchema, loginSchema } from '../validations/auth.validation.js';
import { helperRegistrationSchema } from '../validations/helper.validation.js';

import { authRateLimit } from '../middleware/rateLimit.middleware.js';

const router = express.Router();

router.post('/register', authRateLimit, validateRequest(registerSchema), registerUser);
router.post('/login', authRateLimit, validateRequest(loginSchema), loginUser);
router.post('/refresh', authRateLimit, refreshAccessToken);

// Rekha Helpers have a separate registration path and profile model. Do not
// add Helper to the shared self-selected Patient/Volunteer registration form.
router.post(
  '/register-helper',
  authRateLimit,
  helperUploadCapacity,
  parseHelperVerificationUpload,
  validateRequest(helperRegistrationSchema),
  registerHelper,
);

// Doctor registration with document uploads
router.post(
  '/register-doctor',
  authRateLimit,
  upload.fields([
    { name: 'medicalLicense', maxCount: 1 },
    { name: 'degreeCertificate', maxCount: 1 },
    { name: 'governmentIdProof', maxCount: 1 }
  ]),
  cleanupUploadedFilesOnFailure,
  registerDoctor,
  handleMulterError
);

// Partner registration with document uploads
router.post(
  '/register-partner',
  authRateLimit,
  upload.fields([
    { name: 'governmentIdProof', maxCount: 1 },
    { name: 'medicalRegistrationCert', maxCount: 1 }
  ]),
  cleanupUploadedFilesOnFailure,
  registerPartner,
  handleMulterError
);

export default router;
