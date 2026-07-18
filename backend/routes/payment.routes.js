import express from 'express';
import { createOrder, verifyPayment } from '../controllers/payment.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { validateRequest } from '../middleware/validate.middleware.js';
import { createOrderSchema, verifyPaymentSchema } from '../validations/payment.validation.js';

const router = express.Router();

router.post('/create-order', protect, validateRequest(createOrderSchema), createOrder);
router.post('/verify', protect, validateRequest(verifyPaymentSchema), verifyPayment);

export default router;