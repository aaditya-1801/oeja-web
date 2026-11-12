import express from 'express';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { validateRequest } from '../middleware/validate.middleware.js';
import { createRekhaBookingSchema, slotsQuerySchema } from '../validations/rekhaBooking.validation.js';
import { cancelMyRekhaBooking, createRekhaBooking, getMyRekhaBooking, getMyRekhaMeetingCode, getRekhaSlots, listBookablePatients, listMyRekhaBookings } from '../controllers/rekhaBooking.controller.js';
import { requireRekhaIndexes } from '../middleware/rekhaReadiness.middleware.js';
import { getPublicRekhaPricing } from '../controllers/rekhaPricing.controller.js';
import { requirePaymentInfrastructureReady } from '../middleware/paymentReadiness.middleware.js';
import { createRekhaPaymentOrder, getRekhaPaymentStatus, verifyRekhaPayment } from '../controllers/rekhaPayment.controller.js';

const router = express.Router();
router.get('/pricing', requirePaymentInfrastructureReady, getPublicRekhaPricing);
const requireActivePatient = (req, res, next) => {
  if (req.user?.isActive === false) return res.status(403).json({ message: 'Active Patient account required.' });
  next();
};
router.use(protect, authorizeRoles('Patient'), requireActivePatient, requireRekhaIndexes);
router.post('/bookings', (req, res, next) => {
  const key = req.get('Idempotency-Key');
  if (typeof key !== 'string' || key.length < 8 || key.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(key)) return res.status(400).json({ message: 'A valid Idempotency-Key header is required.' });
  req.idempotencyKey = key;
  next();
});
router.get('/slots', (req, res, next) => {
  const { error, value } = slotsQuerySchema.validate(req.query, { abortEarly: false, convert: true });
  if (error) return res.status(400).json({ message: 'Validation failed', errors: error.details.map((detail) => ({ field: detail.path.join('.'), message: detail.message })) });
  req.validatedQuery = value;
  next();
}, getRekhaSlots);
router.get('/patients', listBookablePatients);
router.post('/bookings', validateRequest(createRekhaBookingSchema), createRekhaBooking);
router.post('/bookings/:bookingId/payment-orders', requirePaymentInfrastructureReady, createRekhaPaymentOrder);
router.post('/bookings/:bookingId/payments/verify', requirePaymentInfrastructureReady, verifyRekhaPayment);
router.get('/bookings/:bookingId/payment-status', requirePaymentInfrastructureReady, getRekhaPaymentStatus);
router.get('/bookings', listMyRekhaBookings);
router.get('/bookings/:bookingId/meeting-code', getMyRekhaMeetingCode);
router.get('/bookings/:bookingId', getMyRekhaBooking);
router.post('/bookings/:bookingId/cancel', cancelMyRekhaBooking);
export default router;
