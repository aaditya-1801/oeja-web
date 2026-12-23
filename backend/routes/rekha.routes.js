import express from 'express';
import { serveLocalRekhaDocument } from '../services/rekhaLocalPrivateStorage.service.js';
import multer from 'multer';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { VAULT_MAX_FILE_SIZE_BYTES } from '../constants/vault.js';
import { validateRequest } from '../middleware/validate.middleware.js';
import {
  createRekhaBookingSchema,
  estimateRekhaPricingSchema,
  slotsQuerySchema,
} from '../validations/rekhaBooking.validation.js';
import {
  cancelMyRekhaBooking,
  createRekhaBooking,
  getMyRekhaBooking,
  getMyRekhaMeetingCode,
  getRekhaSlots,
  listBookablePatients,
  listMyRekhaBookings,
} from '../controllers/rekhaBooking.controller.js';
import { assertConversation, REKHA_CHAT_FILE_LIMIT } from '../services/rekhaChat.service.js';
import { requireRekhaIndexes } from '../middleware/rekhaReadiness.middleware.js';
import { estimateRekhaBookingPrice, getPublicRekhaPricing } from '../controllers/rekhaPricing.controller.js';
import { requirePaymentInfrastructureReady } from '../middleware/paymentReadiness.middleware.js';
import { completeRekhaDemoPaymentRequest, createRekhaPaymentOrder, getRekhaPaymentStatus, verifyRekhaPayment } from '../controllers/rekhaPayment.controller.js';
import { countAvailableRekhaWorkers, discoverAvailableRekhaWorkers } from '../controllers/helper.controller.js';
import {
  chooseShiftReplacement,
  createRekhaComplaint,
  downloadBookingChatAttachment,
  fileRekhaInsuranceClaim,
  finishShiftHandover,
  getBookingChat,
  getBookingTimeline,
  handleQrPaymentAction,
  listBookingShifts,
  postBookingChat,
  raiseRekhaEmergency,
  readBookingChat,
  requestMaskedCall,
  settleFinalBillBalance,
  submitRekhaRating,
  syncBookingReportsToAbha,
  uploadRekhaVisitPhotoToVault,
} from '../controllers/rekhaOperations.controller.js';

const router = express.Router();
const rekhaPhotoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: VAULT_MAX_FILE_SIZE_BYTES },
});

// Short-lived signed downloads issued by the Admin-only verification endpoint.
router.get('/private-documents/:token', serveLocalRekhaDocument);

// Public pricing & upfront hourly price estimator
router.get('/pricing', getPublicRekhaPricing);
router.post('/pricing/estimate', validateRequest(estimateRekhaPricingSchema), estimateRekhaBookingPrice);

const requireActivePatient = (req, res, next) => {
  if (req.user?.isActive === false) return res.status(403).json({ message: 'Active Patient account required.' });
  next();
};

// Authenticated multi-role booking collaboration endpoints (Booker, Helper, Ops)
router.get('/bookings/:bookingId/timeline', protect, authorizeRoles('Patient', 'Helper', 'Admin'), getBookingTimeline);
const chatRoles = authorizeRoles('Patient', 'Helper', 'Admin');
const chatUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: REKHA_CHAT_FILE_LIMIT, files: 2, fields: 6, fieldSize: 8000 },
});
const parseChatUpload = (parser) => async (req, res, next) => {
  if (!req.is('multipart/form-data')) return next();
  try { await assertConversation({ bookingId: req.params.bookingId, user: req.user }); }
  catch (error) { return res.status(error.status || 500).json({ message: error.status ? error.message : 'Unable to authorize upload.' }); }
  return parser(req, res, (error) => {
    if (error?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ message: 'Each chat file must be 10 MB or smaller.' });
    if (error) return res.status(400).json({ message: 'Invalid chat upload.' });
    return next();
  });
};
const chatPath = '/bookings/:bookingId/chat';
router.get(chatPath, protect, chatRoles, getBookingChat);
router.post(chatPath, protect, chatRoles, parseChatUpload(chatUpload.fields([
  { name: 'attachment', maxCount: 1 }, { name: 'qrImage', maxCount: 1 },
])), postBookingChat);
router.post(`${chatPath}/read`, protect, chatRoles, readBookingChat);
router.post(`${chatPath}/:messageId/qr-action`, protect, chatRoles, parseChatUpload(chatUpload.single('receipt')), handleQrPaymentAction);
router.get(`${chatPath}/:messageId/files/:part`, protect, chatRoles, downloadBookingChatAttachment);
router.post('/bookings/:bookingId/masked-call', protect, authorizeRoles('Patient', 'Helper', 'Admin'), requestMaskedCall);
router.get('/bookings/:bookingId/shifts', protect, authorizeRoles('Patient', 'Helper', 'Admin'), listBookingShifts);
router.post('/bookings/:bookingId/shifts/handover', protect, authorizeRoles('Patient', 'Helper', 'Admin'), finishShiftHandover);
router.post('/bookings/:bookingId/emergency', protect, authorizeRoles('Patient', 'Helper'), raiseRekhaEmergency);
router.post('/bookings/:bookingId/ratings', protect, authorizeRoles('Patient', 'Helper'), submitRekhaRating);
router.post('/bookings/:bookingId/insurance-claims', protect, authorizeRoles('Patient', 'Helper', 'Admin'), fileRekhaInsuranceClaim);
router.post(
  '/bookings/:bookingId/visit-photos',
  protect,
  authorizeRoles('Patient', 'Helper'),
  rekhaPhotoUpload.single('photo'),
  uploadRekhaVisitPhotoToVault
);

// Booker (Patient) routes
router.use(protect, authorizeRoles('Patient'), requireActivePatient);

// Worker discovery for Booker selection (Blueprint Slide 2 & 9)
router.get('/workers', discoverAvailableRekhaWorkers);
router.get('/workers/count', countAvailableRekhaWorkers);

router.use(requireRekhaIndexes);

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
router.post('/bookings/:bookingId/demo-payment', completeRekhaDemoPaymentRequest);
router.post('/bookings/:bookingId/payment-orders', requirePaymentInfrastructureReady, createRekhaPaymentOrder);
router.post('/bookings/:bookingId/payments/verify', requirePaymentInfrastructureReady, verifyRekhaPayment);
router.get('/bookings/:bookingId/payment-status', requirePaymentInfrastructureReady, getRekhaPaymentStatus);
router.post('/bookings/:bookingId/settle-balance', settleFinalBillBalance);
router.post('/bookings/:bookingId/sync-abha', syncBookingReportsToAbha);
router.post('/bookings/:bookingId/shifts/replacement', chooseShiftReplacement);
router.post('/bookings/:bookingId/complaints', createRekhaComplaint);
router.get('/bookings', listMyRekhaBookings);
router.get('/bookings/:bookingId/meeting-code', getMyRekhaMeetingCode);
router.get('/bookings/:bookingId', getMyRekhaBooking);
router.post('/bookings/:bookingId/cancel', cancelMyRekhaBooking);

export default router;
