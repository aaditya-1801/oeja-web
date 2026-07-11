import { razorpayInstance, isRazorpayMock } from '../services/payment.service.js';
import Payment from '../models/Payment.js';
import Appointment from '../models/Appointment.js';
import Doctor from '../models/Doctor.js';
import crypto from 'crypto';
import logger from '../utils/logger.js';

const clientMessage = (err) =>
  process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message;

// @desc    Create a new payment order
// @route   POST /api/payments/create-order
// @access  Private (Patient or Guest)
export const createOrder = async (req, res) => {
  try {
    const { appointmentId } = req.body;

    if (!appointmentId) {
      return res.status(400).json({ message: 'appointmentId is required' });
    }

    const appointment = await Appointment.findById(appointmentId).populate('doctor');
    if (!appointment) {
      return res.status(404).json({ message: 'Appointment not found' });
    }

    if (!appointment.doctor) {
      return res.status(400).json({ message: 'No doctor linked to this appointment' });
    }

    const fee = appointment.doctor.consultationFee;
    if (!fee || fee <= 0) {
      return res.status(400).json({ message: 'Doctor has no valid consultation fee configured' });
    }

    // Server-authoritative amount — never trust the client for pricing.
    const amount = fee;

    const options = {
      amount:   amount * 100, // paise
      currency: 'INR',
      receipt:  `receipt_${appointmentId}`,
    };

    let order;
    if (isRazorpayMock) {
      order = {
        id:           `mock_order_${crypto.randomBytes(8).toString('hex')}`,
        entity:       'order',
        amount:       options.amount,
        amount_paid:  0,
        amount_due:   options.amount,
        currency:     options.currency,
        receipt:      options.receipt,
        status:       'created',
        attempts:     0,
        notes:        [],
        created_at:   Math.floor(Date.now() / 1000)
      };
    } else {
      try {
        order = await razorpayInstance.orders.create(options);
      } catch (razorpayError) {
        logger.warn('Razorpay order creation failed — falling back to mock order', {
          amount,
          appointmentId,
          error: { message: razorpayError.message || JSON.stringify(razorpayError) },
        });
        // Fallback: Generate a mock order
        order = {
          id:           `mock_order_${crypto.randomBytes(8).toString('hex')}`,
          entity:       'order',
          amount:       options.amount,
          amount_paid:  0,
          amount_due:   options.amount,
          currency:     options.currency,
          receipt:      options.receipt,
          status:       'created',
          attempts:     0,
          notes:        [],
          created_at:   Math.floor(Date.now() / 1000)
        };
      }
    }

    // Build payment record depending on caller type
    const paymentData = {
      appointment:      appointmentId || undefined,
      amount,
      razorpayOrderId:  order.id,
    };

    if (req.isGuest) {
      paymentData.guestUser = req.guest._id;
    } else {
      paymentData.patient = req.user.patientProfile;
    }

    const payment = await Payment.create(paymentData);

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
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, paymentId } = req.body;

    const allowMock = process.env.NODE_ENV !== 'production' && isRazorpayMock;
    const isMock = razorpay_order_id && razorpay_order_id.startsWith('mock_order_');

    if (isMock && allowMock) {
      await Payment.findByIdAndUpdate(paymentId, {
        razorpayPaymentId: razorpay_payment_id || `mock_payment_${crypto.randomBytes(8).toString('hex')}`,
        status:            'Completed',
      });
      return res.status(200).json({ message: 'Payment verified successfully (Mock Mode)' });
    }

    const sign         = razorpay_order_id + '|' + razorpay_payment_id;
    const expectedSign = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(sign.toString())
      .digest('hex');

    if (razorpay_signature === expectedSign) {
      await Payment.findByIdAndUpdate(paymentId, {
        razorpayPaymentId: razorpay_payment_id,
        status:            'Completed',
      });
      res.status(200).json({ message: 'Payment verified successfully' });
    } else {
      // Log signature mismatch as a security warning — could indicate tampering.
      logger.warn('Payment signature verification failed — possible tampering', {
        paymentId,
        razorpay_order_id,
      });
      await Payment.findByIdAndUpdate(paymentId, { status: 'Failed' });
      res.status(400).json({ message: 'Invalid signature' });
    }
  } catch (error) {
    logger.error('verifyPayment failed', { userId: req.user?._id, paymentId: req.body?.paymentId, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};