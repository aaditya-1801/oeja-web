
import express from 'express';

import {
  sendShareOtp,
  verifyShareOtpForLink,
  getSharedRecords,
} from '../controllers/vaultShare.controller.js';

const router = express.Router();

// Public routes: possession of the unguessable share token is required.
// Record access additionally requires successful phone OTP verification.
router.post('/:token/otp', sendShareOtp);
router.post('/:token/verify', verifyShareOtpForLink);
router.get('/:token/records', getSharedRecords);

export default router;
