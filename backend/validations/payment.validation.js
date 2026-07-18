import Joi from 'joi';

// MongoDB ObjectId is a 24-character hex string.
const objectId = Joi.string()
  .regex(/^[0-9a-fA-F]{24}$/)
  .messages({ 'string.pattern.base': '{{#label}} must be a valid ID' });

// ── Create Payment Order ─────────────────────────────────────────────────────

export const createOrderSchema = Joi.object({
  appointmentId: objectId.required().messages({
    'any.required': 'appointmentId is required',
    'string.empty': 'appointmentId is required',
  }),
});

// ── Verify Payment ───────────────────────────────────────────────────────────

export const verifyPaymentSchema = Joi.object({
  razorpay_order_id: Joi.string().required().messages({
    'any.required': 'razorpay_order_id is required',
    'string.empty': 'razorpay_order_id is required',
  }),
  razorpay_payment_id: Joi.string().allow('').optional(),
  razorpay_signature: Joi.string().allow('').optional(),
  paymentId: objectId.required().messages({
    'any.required': 'paymentId is required',
    'string.empty': 'paymentId is required',
  }),
});
