import express from 'express';
import {
  cancelAskDocCheckout, checkoutCallback, createCheckout, initAskDoc, readAvailableDoctors, readCheckout,
  requireAskDocUser, resendOtp, selectDoctor, verifyOtp, createDemoConsultation,
} from '../controllers/askdoc.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authRateLimit, createAuthRateLimit } from '../middleware/rateLimit.middleware.js';

const router = express.Router();
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
const checkoutLimit = createAuthRateLimit({ max: 20, windowMs: 60_000 });

router.post('/init', authRateLimit, initAskDoc);
router.post('/verify-otp', authRateLimit, verifyOtp);
router.post('/resend-otp', authRateLimit, resendOtp);
router.get('/checkout/callback', checkoutLimit, checkoutCallback);
router.use(protect, requireAskDocUser);
router.get('/doctors/available', readAvailableDoctors);
router.get('/checkout', readCheckout);
router.get('/checkout/:id', readCheckout);
router.post('/checkout', checkoutLimit, createCheckout);
router.post('/checkout/demo', checkoutLimit, createDemoConsultation);
router.post('/checkout/:id/cancel', checkoutLimit, cancelAskDocCheckout);
router.post('/select-doctor', checkoutLimit, selectDoctor);

export default router;
