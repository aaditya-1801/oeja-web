import express from 'express';
import { 
  registerUser, 
  loginUser, 
  registerDoctor, 
  registerPartner 
} from '../controllers/auth.controller.js';
import upload from '../middleware/upload.middleware.js';

const router = express.Router();

router.post('/register', registerUser);
router.post('/login', loginUser);

// Doctor registration with document uploads
router.post(
  '/register-doctor',
  upload.fields([
    { name: 'medicalLicense', maxCount: 1 },
    { name: 'degreeCertificate', maxCount: 1 },
    { name: 'governmentIdProof', maxCount: 1 }
  ]),
  registerDoctor
);

// Partner registration with document uploads
router.post(
  '/register-partner',
  upload.fields([
    { name: 'governmentIdProof', maxCount: 1 },
    { name: 'medicalRegistrationCert', maxCount: 1 }
  ]),
  registerPartner
);

export default router;