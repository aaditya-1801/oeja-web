import { createRekhaPaymentService } from './rekhaPayment.service.js';

import { isRekhaDemoPaymentEnabled } from './rekhaDemoConfig.js';
import { rekhaAssignmentOfferService } from './rekhaAssignmentOffer.service.js';
import { assertRekhaIndexesReady } from './rekhaDatabaseReadiness.service.js';
import { assertMeetingCodeConfigured } from './rekhaMeetingCode.service.js';
import logger from '../utils/logger.js';

const demoUnavailable = () => Object.assign(new Error('Demo payment is not available.'), { status: 404 });

// A deterministic, local provider order. No card or UPI data is collected or sent to Razorpay.
const service = createRekhaPaymentService({
  providerFactory: () => ({ orders: { create: async ({ amount, currency, receipt }) => ({
    id: 'order_rekha_demo_' + receipt.replace(/^rekha_/, ''), amount, currency, receipt,
  }) } }),
  environmentFactory: () => 'demo',
});

export const completeRekhaDemoPayment = async ({ bookingId, userId, idempotencyKey, method = 'upi' }) => {
  if (!isRekhaDemoPaymentEnabled()) throw demoUnavailable();
  if (!['upi', 'card', 'netbanking'].includes(method)) {
    throw Object.assign(new Error('Select a demo payment method.'), { status: 400 });
  }
  const previous = await service.getPaymentStatus({ bookingId, userId });
  if (previous.demoPaid && previous.bookingStatus === 'confirmed') return previous;
  if (!previous.demoPaymentAvailable) throw Object.assign(new Error('This booking already has a real payment attempt.'), { status: 409 });
  await assertRekhaIndexesReady();
  assertMeetingCodeConfigured();
  const { payment, order } = await service.createOrder({ bookingId, userId, idempotencyKey, demoMethod: method });
  if (payment.providerEnvironment !== 'demo' || !order.id.startsWith('order_rekha_demo_')) {
    throw Object.assign(new Error('This booking already has a real payment attempt.'), { status: 409 });
  }
  await service.processAuthoritativePayment({
    payment,
    providerPayment: {
      id: 'pay_rekha_demo_' + payment._id.toString(), order_id: order.id,
      amount: payment.amountPaise, currency: payment.currency, status: 'captured',
    },
    requestId: 'demo:' + payment._id.toString(),
  });
  // Capture commits first. The durable assignment worker retries if no one is online
  // or if this immediate attempt loses a race with the worker.
  const status = await service.getPaymentStatus({ bookingId, userId });
  if (status.demoPaid && status.bookingStatus === 'confirmed') {
    try {
      await rekhaAssignmentOfferService.advanceBooking({ bookingId });
    } catch (error) {
      logger.warn('Rekha demo assignment deferred to worker', { bookingId, code: error.code });
    }
  }
  return status;
};
