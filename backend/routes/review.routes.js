import express from 'express';
import { addReview } from '../controllers/review.controller.js';
import { protect } from '../middleware/auth.middleware.js';

const router = express.Router();
router.post('/', protect, addReview);
export default router;