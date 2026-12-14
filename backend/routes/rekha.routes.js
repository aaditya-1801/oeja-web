import express from 'express';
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
import { requireRekhaIndexes } from '../middleware/rekhaReadiness.middleware.js';
import { estimateRekhaBookingPrice, getPublicRekhaPricing } from '../controllers/rekhaPricing.controller.js';
import { requirePaymentInfrastructureReady } from '../middleware/paymentReadiness.middleware.js';
import { createRekhaPaymentOrder, getRekhaPaymentStatus, verifyRekhaPayment } from '../controllers/rekhaPayment.controller.js';
import { discoverAvailableRekhaWorkers } from '../controllers/helper.controller.js';
import { readLocalPrivateDocumentByToken } from '../services/privateObjectStorage.service.js';
import {
  chooseShiftReplacement,
  closeBookingChat,
  confirmDevRekhaBookingPayment,
  confirmRekhaJobClosure,
  createRekhaComplaint,
  disputeRekhaJobClosure,
  fileRekhaInsuranceClaim,
  finishShiftHandover,
  getBookingChat,
  getBookingChatFileUrl,
  getBookingTimeline,
  handleQrPaymentAction,
  listBookingShifts,
  postBookingChat,
  raiseRekhaEmergency,
  requestMaskedCall,
  saveBookingChatFileToVault,
  settleFinalBillBalance,
  streamBookingCallRecording,
  submitRekhaRating,
  syncBookingReportsToAbha,
  uploadBookingCallRecording,
  uploadBookingChatFile,
  uploadRekhaVisitPhotoToVault,
} from '../controllers/rekhaOperations.controller.js';
import { MAX_CALL_RECORDING_BYTES } from '../services/rekhaCallRecording.service.js';

const router = express.Router();

// Dev-only signed private KYC document endpoint (used only when REKHA_STORAGE_MODE=local in non-production)
router.get('/private-documents/:token', async (req, res) => {
  try {
    const { buffer, contentType, key } = await readLocalPrivateDocumentByToken(req.params.token);
    const filename = key.split('/').pop()?.replace(/[^a-zA-Z0-9._-]/g, '_') || 'document';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(buffer);
  } catch (error) {
    return res.status(error.status || 403).json({ message: error.message || 'Unable to load private document.' });
  }
});
const rekhaPhotoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: VAULT_MAX_FILE_SIZE_BYTES },
});
const rekhaCallAudioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_CALL_RECORDING_BYTES },
});

// Public pricing & upfront hourly price estimator
router.get('/pricing', getPublicRekhaPricing);
router.post('/pricing/estimate', validateRequest(estimateRekhaPricingSchema), estimateRekhaBookingPrice);

const requireActivePatient = (req, res, next) => {
  if (req.user?.isActive === false) return res.status(403).json({ message: 'Active Patient account required.' });
  next();
};

// Authenticated multi-role booking collaboration endpoints (Booker, Helper, Ops)
router.get('/bookings/:bookingId/timeline', protect, authorizeRoles('Patient', 'Helper', 'Admin'), getBookingTimeline);
router.get('/bookings/:bookingId/chat', protect, authorizeRoles('Patient', 'Helper', 'Admin'), getBookingChat);
router.post('/bookings/:bookingId/chat', protect, authorizeRoles('Patient', 'Helper', 'Admin'), postBookingChat);
router.post('/bookings/:bookingId/chat/upload', protect, authorizeRoles('Patient', 'Helper', 'Admin'), rekhaPhotoUpload.single('file'), uploadBookingChatFile);
router.get('/bookings/:bookingId/chat/:messageId/file', protect, authorizeRoles('Patient', 'Helper', 'Admin'), getBookingChatFileUrl);
router.post('/bookings/:bookingId/chat/:messageId/save-to-vault', protect, authorizeRoles('Patient', 'Admin'), saveBookingChatFileToVault);
router.post('/bookings/:bookingId/chat/close', protect, authorizeRoles('Patient', 'Helper', 'Admin'), closeBookingChat);
router.post('/bookings/:bookingId/chat/:messageId/qr-action', protect, authorizeRoles('Patient', 'Helper', 'Admin'), handleQrPaymentAction);
router.post('/bookings/:bookingId/masked-call', protect, authorizeRoles('Patient', 'Helper', 'Admin'), requestMaskedCall);
router.post('/bookings/:bookingId/calls/recording', protect, authorizeRoles('Patient', 'Helper', 'Admin'), rekhaCallAudioUpload.single('audio'), uploadBookingCallRecording);
router.get('/bookings/:bookingId/calls/:messageId/audio', protect, authorizeRoles('Patient', 'Helper', 'Admin'), streamBookingCallRecording);
router.post('/bookings/:bookingId/confirm-closure', protect, authorizeRoles('Patient', 'Admin'), confirmRekhaJobClosure);
router.post('/bookings/:bookingId/dispute-closure', protect, authorizeRoles('Patient'), disputeRekhaJobClosure);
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
router.post('/bookings/:bookingId/payment-orders', requirePaymentInfrastructureReady, createRekhaPaymentOrder);
router.post('/bookings/:bookingId/payments/verify', requirePaymentInfrastructureReady, verifyRekhaPayment);
router.get('/bookings/:bookingId/payment-status', requirePaymentInfrastructureReady, getRekhaPaymentStatus);
router.post('/bookings/:bookingId/confirm-dev-payment', confirmDevRekhaBookingPayment);
router.post('/bookings/:bookingId/settle-balance', settleFinalBillBalance);
router.post('/bookings/:bookingId/sync-abha', syncBookingReportsToAbha);
router.post('/bookings/:bookingId/shifts/replacement', chooseShiftReplacement);
router.post('/bookings/:bookingId/complaints', createRekhaComplaint);
router.get('/bookings', listMyRekhaBookings);
router.get('/bookings/:bookingId/meeting-code', getMyRekhaMeetingCode);
router.get('/bookings/:bookingId', getMyRekhaBooking);
router.post('/bookings/:bookingId/cancel', cancelMyRekhaBooking);

export default router;
