import { razorpayInstance, isRazorpayConfigured } from '../services/payment.service.js';
import Payment from '../models/Payment.js';
import Appointment from '../models/Appointment.js';
import Patient from '../models/Patient.js';
import { confirmedAppointment, publicAppointment } from '../services/appointmentConfirmation.service.js';
import crypto from 'crypto';
import logger from '../utils/logger.js';

const clientMessage = (err) =>
  process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message;

async function paymentOwner(req) {
  if (req.isGuest && req.guest?._id) return { guestUser: req.guest._id };
  if (req.user?.role !== 'Patient') return null;
  const patient = await Patient.findOne({ user: req.user._id });
  return patient ? { patient: patient._id } : null;
}

// @desc    Create a new payment order
// @route   POST /api/payments/create-order
// @access  Private (Patient or Guest)
export const createOrder = async (req, res) => {
  try {
    if (!isRazorpayConfigured || !razorpayInstance) {
      return res.status(503).json({
        message: 'Razorpay payment processing is not configured on this server.',
        code: 'PAYMENT_PROVIDER_NOT_CONFIGURED',
      });
    }

    const { appointmentId } = req.body;

    if (!appointmentId) {
      return res.status(400).json({ message: 'appointmentId is required' });
    }

    const owner = await paymentOwner(req);
    const appointment = owner && await Appointment.findOne({ _id: appointmentId, ...owner }).populate('doctor');
    if (!appointment) {
      return res.status(404).json({ message: 'Appointment not found' });
    }

    if (appointment.testName === 'AskDoc consultation') {
      return res.status(409).json({ message: 'Manage your AskDoc payment through AskDoc checkout.' });
    }

    if (appointment.demoPayment || appointment.paymentVerified || !['Scheduled', 'Accepted'].includes(appointment.status)) {
      return res.status(409).json({ message: 'This appointment is not awaiting payment.' });
    }

    if (!appointment.doctor) {
      return res.status(400).json({ message: 'No doctor linked to this appointment' });
    }

    const fee = appointment.consultationFee ?? appointment.doctor.consultationFee;
    if (!fee || fee <= 0) {
      return res.status(400).json({ message: 'Doctor has no valid consultation fee configured' });
    }

    // Server-authoritative amount — never trust the client for pricing.
    const amount = fee;

    const options = {
      amount:   Math.round(amount * 100), // paise
      currency: 'INR',
      receipt:  `receipt_${appointmentId}`,
    };

    // No simulated provider response: a provider error follows the existing
    // request error path and cannot produce an order/payment success response.
    const order = await razorpayInstance.orders.create(options);

    // Build payment record depending on caller type
    const paymentData = {
      appointment:      appointmentId || undefined,
      amount,
      razorpayOrderId:  order.id,
    };

    const payment = await Payment.create({ ...paymentData, ...owner });

    res.status(200).json({ order, paymentId: payment._id });
  } catch (error) {
    logger.error('createOrder failed', { userId: req.user?._id, guestId: req.guest?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Verify payment signature
// @route   POST /api/payments/verify
// @access  Private
export const verifyPayment = async (req, res) => {
  try {
    if (!isRazorpayConfigured || !razorpayInstance) {
      return res.status(503).json({
        message: 'Razorpay payment processing is not configured on this server.',
        code: 'PAYMENT_PROVIDER_NOT_CONFIGURED',
      });
    }

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, paymentId } = req.body;

    const sign         = razorpay_order_id + '|' + razorpay_payment_id;
    const expectedSign = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(sign.toString())
      .digest('hex');

    if (!razorpay_payment_id || razorpay_signature !== expectedSign) {
      return res.status(400).json({ message: 'Invalid signature' });
    }
    const owner = await paymentOwner(req);
    const payment = owner && await Payment.findOne({ _id: paymentId, razorpayOrderId: razorpay_order_id });
    const booking = payment && await Appointment.findOne({ _id: payment.appointment, ...owner });
    if (!booking || booking.demoPayment || booking.testName === 'AskDoc consultation') {
      return res.status(404).json({ message: 'Appointment payment not found.' });
    }
    const captured = await razorpayInstance.payments.fetch(razorpay_payment_id);
    if (captured.id !== razorpay_payment_id || captured.order_id !== payment.razorpayOrderId ||
        captured.currency !== payment.currency || Number(captured.amount) !== Math.round(payment.amount * 100) ||
        (booking.consultationFee != null && booking.consultationFee !== payment.amount)) {
      return res.status(409).json({ message: 'Payment does not match this booking.' });
    }
    if (captured.status !== 'captured') {
      return res.status(409).json({ message: 'Payment capture is not confirmed. Check status before paying again.' });
    }
    const saved = await Payment.updateOne({
      _id: payment._id, $or: [{ status: { $ne: 'Completed' } }, { razorpayPaymentId: razorpay_payment_id }],
    }, { $set: { status: 'Completed', razorpayPaymentId: razorpay_payment_id, ...owner } });
    if (!saved.matchedCount) return res.status(409).json({ message: 'Payment already recorded.' });

    // Only the first capture queues a receipt. A replay may repair a missing Zoom link.
    const active = { _id: booking._id, ...owner, status: { $in: ['Scheduled', 'Accepted'] } };
    const paid = await Appointment.findOneAndUpdate({ ...active, paymentVerified: { $ne: true } }, {
      $set: { paymentVerified: true, consultationFee: payment.amount, ...(!req.isGuest && { confirmationDueAt: new Date() }) },
    }, { new: true }) || await Appointment.findOne({ ...active, paymentVerified: true });
    const current = paid && await confirmedAppointment(paid);
    return res.status(200).set('Cache-Control', 'private, no-store').json({
      message: current ? 'Payment verified successfully' : 'Payment verified. Please contact support about the appointment status.',
      appointment: current ? publicAppointment(current) : null,
    });
  } catch (error) {
    logger.error('verifyPayment failed', { userId: req.user?._id, paymentId: req.body?.paymentId, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};
