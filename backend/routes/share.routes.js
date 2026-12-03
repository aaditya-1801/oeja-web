import express from 'express';
import rateLimit from 'express-rate-limit';
import {
  sendShareOtp,
  verifyShareOtpForLink,
  getSharedRecords,
  refreshSharedRecordUrl,
} from '../controllers/vaultShare.controller.js';

const router = express.Router();

const shareOtpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many OTP requests for this share link. Please try again shortly.' },
});

const shareVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many verification attempts. Please try again later.' },
});

// Public routes: possession of the unguessable share token is required.
// Record access additionally requires successful phone OTP verification.
router.post('/:token/otp', shareOtpLimiter, sendShareOtp);
router.post('/:token/verify', shareVerifyLimiter, verifyShareOtpForLink);
router.get('/:token/records', getSharedRecords);
router.get('/:token/records/:recordId/download', refreshSharedRecordUrl);

export default router;
