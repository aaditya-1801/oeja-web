import express from 'express';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import {
  getWorklist,
  claimCase,
  getRadiologyCaseDetails,
  getCentreReportForComparison,
  getViewerToken,
  updateDraftReport,
  requestSignOffOtp,
  signReport,
  submitCentreComparison,
  flagUrgent,
} from '../controllers/radiology.controller.js';

const router = express.Router();

// Partner Radiologist routes (Doctor or Admin; Researchers strictly excluded)
router.use(protect);
router.use(authorizeRoles('Doctor', 'Admin'));

router.get('/worklist', getWorklist);
router.post('/cases/:id/claim', claimCase);
router.get('/cases/:id', getRadiologyCaseDetails);
router.get('/cases/:id/centre-report', getCentreReportForComparison);
router.get('/cases/:id/viewer-token', getViewerToken);
router.put('/cases/:id/draft', updateDraftReport);
router.post('/cases/:id/sign/request-otp', requestSignOffOtp);
router.post('/cases/:id/sign', signReport);
router.post('/cases/:id/compare', submitCentreComparison);
router.post('/cases/:id/urgent', flagUrgent);

export default router;
