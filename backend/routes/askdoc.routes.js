import express from 'express';
import { initAskDoc, verifyOtp, resendOtp, selectDoctor } from '../controllers/askdoc.controller.js';
import { getAvailableDoctors } from '../controllers/doctor.controller.js';
import { protect } from '../middleware/auth.middleware.js';

import { authRateLimit } from '../middleware/rateLimit.middleware.js';

const router = express.Router();

router.post('/init', authRateLimit, initAskDoc);
router.post('/verify-otp', authRateLimit, verifyOtp);
router.post('/resend-otp', authRateLimit, resendOtp);
router.get('/doctors/available', protect, getAvailableDoctors);
router.post('/select-doctor', protect, selectDoctor);
export default router;