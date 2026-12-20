import mongoose from 'mongoose';
import { isRekhaDemoPaymentEnabled } from '../services/rekhaDemoConfig.js';
import { completeRekhaDemoPayment } from '../services/rekhaDemoPayment.service.js';
import { rekhaPaymentService } from '../services/rekhaPayment.service.js';
import logger from '../utils/logger.js';

const sendError = (res, error) => {
  const status = error.status || (error.code === 'PAYMENT_DATABASE_NOT_READY' || error.code === 'PAYMENT_INDEXES_MISSING' || error.code === 'REKHA_PAYMENT_PROVIDER_NOT_READY' ? 503 : 500);
  if (status >= 500) logger.error('Rekha payment request failed', { code: error.code, errorName: error.name });
  return res.status(status).json({ message: status >= 500 ? 'Rekha payment service is unavailable.' : error.message, ...(error.code ? { code: error.code } : {}) });
};

export const createRekhaPaymentOrder = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.bookingId)) return res.status(404).json({ message: 'Booking not found.' });
    if (isRekhaDemoPaymentEnabled()) return res.status(409).json({ message: 'Use the development test checkout.' });
    const result = await rekhaPaymentService.createOrder({ bookingId: req.params.bookingId, userId: req.user._id, idempotencyKey: req.get('Idempotency-Key') });
    return res.status(result.reused ? 200 : 201).json({
      payment: { id: result.payment._id, state: result.payment.state, amountPaise: result.payment.amountPaise, currency: result.payment.currency, pricingConfigVersion: result.payment.pricingConfigVersion },
      order: result.order,
      keyId: process.env.RAZORPAY_KEY_ID,
    });
  } catch (error) { return sendError(res, error); }
};

export const completeRekhaDemoPaymentRequest = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.bookingId)) return res.status(404).json({ message: 'Booking not found.' });
    const result = await completeRekhaDemoPayment({ method: req.body?.method, bookingId: req.params.bookingId, userId: req.user._id, idempotencyKey: req.get('Idempotency-Key') });
    return res.json(result);
  } catch (error) { return sendError(res, error); }
};

export const verifyRekhaPayment = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.bookingId)) return res.status(404).json({ message: 'Booking not found.' });
    const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body || {};
    if (![orderId, paymentId, signature].every((value) => typeof value === 'string' && value.trim())) return res.status(400).json({ message: 'Provider verification fields are required.' });
    const payment = await rekhaPaymentService.verifyAndProcessPayment({ bookingId: req.params.bookingId, userId: req.user._id, orderId, paymentId, signature });
    return res.json({ payment: { state: payment.state, captureState: payment.captureState, amountPaise: payment.amountPaise, currency: payment.currency, capturedAmountPaise: payment.capturedAmountPaise } });
  } catch (error) { return sendError(res, error); }
};

export const getRekhaPaymentStatus = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.bookingId)) return res.status(404).json({ message: 'Booking not found.' });
    return res.json(await rekhaPaymentService.getPaymentStatus({ bookingId: req.params.bookingId, userId: req.user._id }));
  } catch (error) { return sendError(res, error); }
};

export const handleRekhaPaymentWebhook = async (req, res) => {
  try {
    if (!Buffer.isBuffer(req.body)) return res.status(400).json({ message: 'Raw webhook request body is required.' });
    await rekhaPaymentService.receiveWebhook({
      rawBody: req.body,
      signature: req.get('X-Razorpay-Signature'),
      eventId: req.get('X-Razorpay-Event-Id'),
      eventType: req.get('X-Razorpay-Event'),
    });
    return res.sendStatus(200);
  } catch (error) { return sendError(res, error); }
};
