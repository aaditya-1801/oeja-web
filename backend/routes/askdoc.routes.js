import express from 'express';
import { initAskDoc, verifyOtp, resendOtp, selectDoctor } from '../controllers/askdoc.controller.js';
import { getAvailableDoctors } from '../controllers/doctor.controller.js';
import { protect } from '../middleware/auth.middleware.js';

const router = express.Router();

router.post('/init', initAskDoc);
router.post('/verify-otp', verifyOtp);
router.post('/resend-otp', resendOtp);
router.get('/doctors/available', protect, getAvailableDoctors);
router.post('/select-doctor', protect, selectDoctor);
export default router;