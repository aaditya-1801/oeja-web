import express from 'express';
import { addReview, getPerformance } from '../controllers/review.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';

const router = express.Router();
// Only Patients can post reviews for doctors
router.post('/', protect, authorizeRoles('Patient'), addReview);
router.get('/performance', protect, authorizeRoles('Doctor'), getPerformance);
export default router;