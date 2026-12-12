import RefundOperation from '../models/RefundOperation.js';
import RefundAuditEvent from '../models/RefundAuditEvent.js';
import logger from '../utils/logger.js';

export const listAdminRekhaRefunds = async (_req, res) => {
  try {
    const operations = await RefundOperation.find({}).sort({ createdAt: -1 }).limit(500)
      .select('payment booking amountPaise currency policyVersion reason state providerRefundId providerRefundStatus providerRefundCreatedAt completedAt attempts nextAttemptAt lastFailureCode createdAt updatedAt')
      .populate({ path: 'payment', select: 'providerPaymentId capturedAmountPaise refundedAmountPaise currency captureState' })
      .populate({ path: 'booking', select: 'status date hospital manualHospital.name', populate: { path: 'hospital', select: 'name' } })
      .lean();
    const operationIds = operations.map(({ _id }) => _id);
    const events = await RefundAuditEvent.find({ refundOperation: { $in: operationIds } })
      .select('refundOperation action attempt requestId amountPaise providerRefundId outcomeCode occurredAt')
      .sort({ occurredAt: 1 }).lean();
    const eventsByOperation = new Map();
    for (const event of events) {
      const key = event.refundOperation.toString();
      if (!eventsByOperation.has(key)) eventsByOperation.set(key, []);
      eventsByOperation.get(key).push(event);
    }
    return res.json({ refunds: operations.map((operation) => ({
      ...operation,
      booking: operation.booking ? { ...operation.booking, hospital: operation.booking.manualHospital || operation.booking.hospital } : operation.booking,
      providerPaymentId: operation.payment?.providerPaymentId || null,
      payment: operation.payment ? {
        captureState: operation.payment.captureState,
        capturedAmountPaise: operation.payment.capturedAmountPaise,
        refundedAmountPaise: operation.payment.refundedAmountPaise,
      } : null,
      auditEvents: eventsByOperation.get(operation._id.toString()) || [],
    })) });
  } catch (error) {
    logger.error('Unable to load Admin Rekha refunds', { error });
    return res.status(500).json({ message: 'Unable to load Rekha refunds.' });
  }
};
