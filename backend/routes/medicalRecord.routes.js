import express from 'express';
import { 
  createMedicalRecord, 
  getPatientRecords,
  uploadMedicalRecord,
  requestAccess,
  respondToAccessRequest,
  getAccessRequests,
  getApprovedPatientRecords
} from '../controllers/medicalRecord.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import upload from '../middleware/upload.js';
import logger from '../utils/logger.js';

const router = express.Router();

// Create prescription (Doctor only)
router.post('/', protect, authorizeRoles('Doctor'), createMedicalRecord);

// Get patient records (Doctor, Patient, Admin)
router.get('/patient/:patientId', protect, authorizeRoles('Doctor', 'Patient', 'Admin'), getPatientRecords);

// Patient uploads a record
router.post('/upload', protect, authorizeRoles('Patient'), (req, res, next) => {
  upload.single("file")(req, res, (err) => {
    if (err) {
      logger.error('Upload error', { error: err });
      return res.status(500).json({ message: err.message });
    }
    next();
  });
}, uploadMedicalRecord);

// Doctor requests access to patient records
router.post('/request-access', protect, authorizeRoles('Doctor'), requestAccess);

// Patient approves or rejects access request
router.put('/respond-access/:requestId', protect, authorizeRoles('Patient'), respondToAccessRequest);

// Patient gets all access requests
router.get('/access-requests', protect, authorizeRoles('Patient'), getAccessRequests);

// Doctor views approved patient records
router.get('/approved/:patientId', protect, authorizeRoles('Doctor'), getApprovedPatientRecords);

export default router;