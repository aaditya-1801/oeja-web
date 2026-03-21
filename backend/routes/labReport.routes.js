import express from 'express';
import { createLabReport, getPatientReports } from '../controllers/labReport.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';

const router = express.Router();

router.post('/', protect, authorizeRoles('Doctor', 'Partner'), createLabReport);
router.get('/patient/:patientId', protect, getPatientReports);

export default router;