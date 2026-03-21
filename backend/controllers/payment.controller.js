import { razorpayInstance } from '../services/payment.service.js';
import Payment from '../models/Payment.js';
import crypto from 'crypto';

// @desc    Create a new payment order
// @route   POST /api/payments/create-order
// @access  Private (Patient)
export const createOrder = async (req, res) => {
  try {
    const { appointmentId, amount } = req.body;

    // Razorpay expects amount in smallest unit (paise for INR)
    const options = {
      amount: amount * 100, 
      currency: "INR",
      receipt: `receipt_${appointmentId}`,
    };

    const order = await razorpayInstance.orders.create(options);

    // Save the pending intent to DB
    const payment = await Payment.create({
      patient: req.user.patientProfile,
      appointment: appointmentId,
      amount,
      razorpayOrderId: order.id
    });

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

    // Create the expected signature using your secret key
    const sign = razorpay_order_id + "|" + razorpay_payment_id;
    const expectedSign = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
      .update(sign.toString())
      .digest("hex");

    if (razorpay_signature === expectedSign) {
      // Payment is legit
      await Payment.findByIdAndUpdate(paymentId, {
        razorpayPaymentId: razorpay_payment_id,
        status: 'Completed'
      });
      res.status(200).json({ message: "Payment verified successfully" });
    } else {
      // Payment is fake or tampered with
      await Payment.findByIdAndUpdate(paymentId, { status: 'Failed' });
      res.status(400).json({ message: "Invalid signature" });
    }
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};