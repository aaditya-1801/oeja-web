import { razorpayInstance } from '../services/payment.service.js';
import Payment from '../models/Payment.js';
import crypto from 'crypto';

// @desc    Create a new payment order
// @route   POST /api/payments/create-order
// @access  Private (Patient or Guest)
export const createOrder = async (req, res) => {
  try {
    const { appointmentId, amount } = req.body;

    const options = {
      amount: amount * 100, // paise
      currency: 'INR',
      receipt: `receipt_${appointmentId}`,
    };

    const order = await razorpayInstance.orders.create(options);

    // Build payment record depending on caller type
    const paymentData = {
      appointment: appointmentId,
      amount,
      razorpayOrderId: order.id,
    };

    if (req.isGuest) {
      paymentData.guestUser = req.guest._id;
    } else {
      paymentData.patient = req.user.patientProfile;
    }

    const payment = await Payment.create(paymentData);

    res.status(200).json({ order, paymentId: payment._id });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Verify payment signature
// @route   POST /api/payments/verify
// @access  Private
export const verifyPayment = async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, paymentId } = req.body;

    const sign = razorpay_order_id + '|' + razorpay_payment_id;
    const expectedSign = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(sign.toString())
      .digest('hex');

    if (razorpay_signature === expectedSign) {
      await Payment.findByIdAndUpdate(paymentId, {
        razorpayPaymentId: razorpay_payment_id,
        status: 'Completed',
      });
      res.status(200).json({ message: 'Payment verified successfully' });
    } else {
      await Payment.findByIdAndUpdate(paymentId, { status: 'Failed' });
      res.status(400).json({ message: 'Invalid signature' });
    }
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};