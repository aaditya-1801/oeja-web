import express from 'express';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import {
  getWorklist,
  getRadiologyCaseDetails,
  getViewerToken,
  updateDraftReport,
  signReport,
  flagUrgent,
} from '../controllers/radiology.controller.js';

const router = express.Router();

// Specialist review routes (Accessible by Doctor or Admin)
router.use(protect);
router.use(authorizeRoles('Doctor', 'Admin'));

router.get('/worklist', getWorklist);
router.get('/cases/:id', getRadiologyCaseDetails);
router.get('/cases/:id/viewer-token', getViewerToken);
router.put('/cases/:id/draft', updateDraftReport);
router.post('/cases/:id/sign', signReport);
router.post('/cases/:id/urgent', flagUrgent);

export default router;
