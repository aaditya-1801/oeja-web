import express from 'express';
import { 
  registerUser, 
  loginUser, 
  registerDoctor, 
  registerPartner 
} from '../controllers/auth.controller.js';
import upload, { handleMulterError } from '../middleware/upload.middleware.js';
import { validateRequest } from '../middleware/validate.middleware.js';
import { registerSchema, loginSchema } from '../validations/auth.validation.js';

import { authRateLimit } from '../middleware/rateLimit.middleware.js';

const router = express.Router();

router.post('/register', authRateLimit, validateRequest(registerSchema), registerUser);
router.post('/login', authRateLimit, validateRequest(loginSchema), loginUser);

// Doctor registration with document uploads
router.post(
  '/register-doctor',
  authRateLimit,
  upload.fields([
    { name: 'medicalLicense', maxCount: 1 },
    { name: 'degreeCertificate', maxCount: 1 },
    { name: 'governmentIdProof', maxCount: 1 }
  ]),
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
  registerPartner,
  handleMulterError
);

export default router;