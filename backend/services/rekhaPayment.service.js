import crypto from 'node:crypto';
import { isRekhaDemoPaymentEnabled } from './rekhaDemoConfig.js';
import mongoose from 'mongoose';
import RekhaBooking from '../models/RekhaBooking.js';
import RekhaPayment from '../models/RekhaPayment.js';
import WebhookEvent from '../models/WebhookEvent.js';
import LedgerJournal from '../models/LedgerJournal.js';
import LedgerEntry from '../models/LedgerEntry.js';
import RefundOperation from '../models/RefundOperation.js';
import RekhaPaymentAuditEvent from '../models/RekhaPaymentAuditEvent.js';
import { appendLedgerJournal, withMongoTransaction } from './ledger.service.js';
import { isBookingPaymentEligible } from './rekhaPricing.service.js';
import { getRekhaRazorpay, getRazorpayEnvironment, verifyRazorpayPaymentSignature, verifyRazorpayWebhookSignature } from './rekhaRazorpay.service.js';
import { assertPaymentInfrastructureReady } from './paymentDatabaseReadiness.service.js';
import { startResilientWorkerLoop } from '../utils/rekhaWorkerLoop.js';

const safeIdempotencyKey = (key) => typeof key === 'string' && key.length >= 8 && key.length <= 128 && /^[A-Za-z0-9._:-]+$/.test(key);
const orderCreationLeaseMs = () => {
  const configured = Number(process.env.REKHA_PAYMENT_ORDER_LEASE_MS);
  return Number.isSafeInteger(configured) && configured >= 30_000 && configured <= 900_000 ? configured : 300_000;
};
const paymentProjection = 'booking bookedBy attempt idempotencyKey amountPaise currency pricingConfigVersion priceComponents provider providerEnvironment providerOrderId providerPaymentId providerReceipt state captureState capturedAmountPaise refundedAmountPaise capturedAt';
const normalizedPaymentData = (data) => ({
  paymentId: typeof data?.paymentId === 'string' ? data.paymentId : undefined,
  orderId: typeof data?.orderId === 'string' ? data.orderId : undefined,
  amountPaise: Number.isSafeInteger(data?.amount) ? data.amount : undefined,
  currency: typeof data?.currency === 'string' ? data.currency : undefined,
  providerStatus: typeof data?.status === 'string' ? data.status : undefined,
});

export const assertProviderPaymentMatches = ({ providerPayment, payment }) => {
  if (!providerPayment || providerPayment.id !== payment.providerPaymentId
    || providerPayment.order_id !== payment.providerOrderId
    || providerPayment.amount !== payment.amountPaise
    || providerPayment.currency !== payment.currency) {
    throw Object.assign(new Error('Provider payment details do not match the Rekha order.'), { code: 'PAYMENT_PROVIDER_DETAILS_MISMATCH' });
  }
  if (!['captured', 'authorized', 'failed'].includes(providerPayment.status)) {
    throw Object.assign(new Error('Provider payment state is not recognized.'), { code: 'PAYMENT_PROVIDER_STATE_INVALID' });
  }
  return true;
};

export const createRekhaPaymentService = ({
  providerFactory = getRekhaRazorpay,
  environmentFactory = getRazorpayEnvironment,
  bookingModel = RekhaBooking,
  paymentModel = RekhaPayment,
  webhookModel = WebhookEvent,
  refundModel = RefundOperation,
  auditModel = RekhaPaymentAuditEvent,
  journalModel = LedgerJournal,
  entryModel = LedgerEntry,
  transaction = withMongoTransaction,
  readiness = assertPaymentInfrastructureReady,
  paymentSignatureVerifier = verifyRazorpayPaymentSignature,
  webhookSignatureVerifier = verifyRazorpayWebhookSignature,
  now = () => new Date(),
} = {}) => {
  const createOrder = async ({ bookingId, userId, idempotencyKey, demoMethod }) => {
    if (!safeIdempotencyKey(idempotencyKey)) throw Object.assign(new Error('A valid Idempotency-Key header is required.'), { status: 400 });
    await readiness();
    const booking = await bookingModel.findOne({ _id: bookingId, bookedBy: userId }).select('+paymentOrderReference');
    if (!booking) throw Object.assign(new Error('Booking not found.'), { status: 404 });
    if (!isBookingPaymentEligible(booking, now())) throw Object.assign(new Error('Booking is not eligible for payment.'), { status: 409, code: 'BOOKING_NOT_PAYABLE' });
    const snap = booking.priceSnapshot;
    const amountPaise = snap.totalAmountPaise;
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0 || snap.currency !== 'INR'
      || !Array.isArray(snap.components) || snap.components.reduce((sum, component) => sum + component.amountPaise, 0) !== amountPaise) {
      throw Object.assign(new Error('Booking price snapshot is invalid.'), { status: 409, code: 'BOOKING_PRICE_INVALID' });
    }
    const existing = await paymentModel.findOne({ bookedBy: userId, idempotencyKey }).select(paymentProjection);
    if (existing) {
      if (!existing.booking.equals(booking._id)) throw Object.assign(new Error('Idempotency-Key was used for a different booking.'), { status: 409 });
      // A local simulated order is deterministic, so an interrupted create can be safely recovered.
      if (existing.providerEnvironment === 'demo' && isRekhaDemoPaymentEnabled()
        && environmentFactory() === 'demo' && !existing.providerOrderId
        && ['order_pending', 'reconciliation_required'].includes(existing.state)
        && booking.paymentOrderReference === String(existing._id)) {
        const orderId = 'order_rekha_demo_' + existing.providerReceipt.replace(/^rekha_/, '');
        await paymentModel.updateOne({ _id: existing._id, state: { $in: ['order_pending', 'reconciliation_required'] } }, {
          $set: { providerOrderId: orderId, state: 'order_created', orderCreationLeaseUntil: null },
        });
        const recovered = await paymentModel.findById(existing._id).select(paymentProjection);
        return { payment: recovered, order: { id: recovered.providerOrderId, amount: recovered.amountPaise, currency: recovered.currency }, reused: true };
      }
      if (existing.providerOrderId && existing.captureState !== 'captured') return { payment: existing, order: { id: existing.providerOrderId, amount: existing.amountPaise, currency: existing.currency }, reused: true };
      throw Object.assign(new Error('Payment order is being created or requires reconciliation.'), { status: 409, code: 'PAYMENT_ORDER_RECONCILIATION_REQUIRED' });
    }
    if (booking.paymentOrderReference) throw Object.assign(new Error('A payment attempt already exists for this booking.'), { status: 409, code: 'PAYMENT_ATTEMPT_EXISTS' });
    const environment = environmentFactory();
    const attempt = (await paymentModel.countDocuments({ booking: booking._id })) + 1;
    const receipt = `rekha_${new mongoose.Types.ObjectId().toString()}`;
    let payment;
    try {
      payment = await paymentModel.create({
        booking: booking._id, bookedBy: userId, attempt, idempotencyKey, amountPaise, currency: 'INR',
        pricingConfigVersion: snap.pricingConfigVersion,
        priceComponents: snap.components.map(({ code, amountPaise: componentAmount }) => ({ code, amountPaise: componentAmount })),
        ...(environment === 'demo' && { demoMethod }),
        provider: 'razorpay', providerEnvironment: environment, providerReceipt: receipt, state: 'order_pending', captureState: 'pending',
        orderCreationLeaseUntil: new Date(now().getTime() + orderCreationLeaseMs()),
      });
    } catch (error) {
      if (error.code !== 11000) throw error;
      const raced = await paymentModel.findOne({ bookedBy: userId, idempotencyKey }).select(paymentProjection);
      if (raced?.booking.equals(booking._id) && raced.state === 'order_created' && raced.providerOrderId) {
        return { payment: raced, order: { id: raced.providerOrderId, amount: raced.amountPaise, currency: raced.currency }, reused: true };
      }
      throw Object.assign(new Error('A concurrent payment order request is already being processed.'), { status: 409, code: 'PAYMENT_ORDER_IN_PROGRESS' });
    }
    const claimed = await bookingModel.updateOne(
      { _id: booking._id, bookedBy: userId, status: 'pending_payment', capacityReservationState: 'held', expiresAt: { $gt: now() }, $or: [{ paymentOrderReference: { $exists: false } }, { paymentOrderReference: null }] },
      { $set: { paymentOrderReference: String(payment._id) } },
    );
    if (claimed.modifiedCount !== 1) {
      await paymentModel.updateOne({ _id: payment._id, state: 'order_pending' }, { $set: { state: 'failed', orderCreationLeaseUntil: null } });
      throw Object.assign(new Error('Booking is no longer eligible for a payment order.'), { status: 409, code: 'BOOKING_NOT_PAYABLE' });
    }
    try {
      const provider = providerFactory();
      const order = await provider.orders.create({ amount: amountPaise, currency: 'INR', receipt });
      if (!order?.id || order.amount !== amountPaise || order.currency !== 'INR' || order.receipt !== receipt) {
        await paymentModel.updateOne({ _id: payment._id }, { $set: { state: 'reconciliation_required', orderCreationLeaseUntil: null } });
        throw Object.assign(new Error('Razorpay order response failed validation.'), { status: 502, code: 'PAYMENT_ORDER_RESPONSE_INVALID' });
      }
      const stored = await paymentModel.updateOne({ _id: payment._id, state: { $in: ['order_pending', 'reconciliation_required'] } }, { $set: { providerOrderId: order.id, state: 'order_created', orderCreationLeaseUntil: null } });
      if (stored.modifiedCount !== 1) throw Object.assign(new Error('Order creation completed after the payment state changed; reconciliation is required.'), { status: 409, code: 'PAYMENT_ORDER_RECONCILIATION_REQUIRED' });
      return { payment: await paymentModel.findById(payment._id).select(paymentProjection), order: { id: order.id, amount: order.amount, currency: order.currency }, reused: false };
    } catch (error) {
      if (error.code !== 'PAYMENT_ORDER_RESPONSE_INVALID') {
        // A network failure may have happened after Razorpay created the order. Never blindly create a second one.
        await paymentModel.updateOne({ _id: payment._id, state: 'order_pending' }, { $set: { state: 'reconciliation_required', orderCreationLeaseUntil: null } }).catch(() => {});
      }
      throw error;
    }
  };

  const verifyAndProcessPayment = async ({ bookingId, userId, orderId, paymentId, signature }) => {
    await readiness();
    const payment = await paymentModel.findOne({ booking: bookingId, bookedBy: userId, providerOrderId: orderId }).select(paymentProjection);
    if (!payment || payment.providerEnvironment === 'demo') throw Object.assign(new Error('Payment order not found.'), { status: 404 });
    if (!paymentSignatureVerifier({ orderId, paymentId, signature })) throw Object.assign(new Error('Payment signature is invalid.'), { status: 400, code: 'PAYMENT_SIGNATURE_INVALID' });
    const provider = providerFactory();
    const remotePayment = await provider.payments.fetch(paymentId);
    if (remotePayment?.id !== paymentId) throw Object.assign(new Error('Provider payment ID mismatch.'), { status: 409, code: 'PAYMENT_PROVIDER_DETAILS_MISMATCH' });
    assertProviderPaymentMatches({ providerPayment: remotePayment, payment: { ...payment.toObject(), providerPaymentId: paymentId } });
    await processAuthoritativePayment({ payment, providerPayment: remotePayment, sourceEventId: null, requestId: `callback:${payment._id}` });
    return paymentModel.findById(payment._id).select(paymentProjection);
  };

  const processAuthoritativePayment = async ({ payment, providerPayment, sourceEventId, requestId }) => transaction(async (session) => {
    const current = await paymentModel.findById(payment._id).session(session);
    if (!current) throw new Error('Payment record disappeared.');
    if (current.captureState === 'captured' || current.state === 'refunded') return current;
    assertProviderPaymentMatches({ providerPayment, payment: { ...current.toObject(), providerPaymentId: providerPayment.id } });
    if (providerPayment.status !== 'captured') {
      const nextState = providerPayment.status === 'authorized' ? 'authorized' : 'failed';
      await paymentModel.updateOne({ _id: current._id, captureState: { $ne: 'captured' } }, {
        // Razorpay orders may have multiple failed/authorized payment attempts. Keep the
        // unique providerPaymentId on the payment record only for the captured payment.
        $set: { state: nextState, captureState: providerPayment.status },
      }, { session });
      return current;
    }
    const booking = await bookingModel.findById(current.booking).select('+paymentOrderReference').session(session);
    if (!booking) throw new Error('Captured payment has no associated booking.');
    const eligible = isBookingPaymentEligible(booking, now()) && booking.paymentOrderReference === String(current._id);
    const capturedUpdate = await paymentModel.updateOne(
      { _id: current._id, captureState: { $ne: 'captured' }, $or: [{ providerPaymentId: null }, { providerPaymentId: providerPayment.id }] },
      { $set: { providerPaymentId: providerPayment.id, capturedAmountPaise: providerPayment.amount, capturedAt: now(), state: 'captured', captureState: 'captured' } },
      { session },
    );
    if (capturedUpdate.modifiedCount !== 1) return paymentModel.findById(current._id).session(session);
    if (eligible) {
      const assignmentRequestId = String(requestId || `payment:${current._id}`).slice(0, 128);
      const changed = await bookingModel.updateOne({ _id: booking._id, status: 'pending_payment', capacityReservationState: 'held', expiresAt: { $gt: now() }, paymentOrderReference: String(current._id) }, { $set: {
        status: 'confirmed', isDemoPayment: current.providerEnvironment === 'demo', assignmentState: 'pending', assignmentOfferCount: 0,
        activeAssignmentOffer: null, assignmentNextActionAt: now(), assignmentRequestId,
        ...(booking.bookingMode === 'instant' ? { instantAssignmentDeadline: new Date(now().getTime() + 9 * 60_000) } : {}),
      } }, { session });
      if (changed.modifiedCount !== 1) throw Object.assign(new Error('Booking confirmation raced with expiry or cancellation.'), { code: 'BOOKING_CONFIRMATION_RACE' });
    } else {
      const [audit] = await auditModel.create([{
        payment: current._id, booking: booking._id, action: 'LATE_CAPTURE_REFUND_DETERMINED', sourceEventId: sourceEventId || null,
        requestId: String(requestId || 'provider-verification').slice(0, 128), bookingStateAtDetermination: booking.status,
        amountPaise: providerPayment.amount, occurredAt: now(),
      }], { session });
      await refundModel.create([{
        payment: current._id, booking: booking._id, idempotencyKey: `late_capture_${current._id}`,
        amountPaise: providerPayment.amount, currency: 'INR', policyVersion: booking.priceSnapshot?.refundPolicyVersion || current.pricingConfigVersion,
        reason: 'paid_unfulfilled', determinationAuditEventId: audit._id, state: 'queued',
      }], { session });
    }
    await appendLedgerJournal({
      journal: { sourceType: 'payment_capture', sourceId: String(current._id), booking: booking._id, payment: current._id, amountPaise: providerPayment.amount, currency: 'INR', state: 'posted', postedAt: now() },
      entries: [
        { account: 'RAZORPAY_CLEARING', side: 'debit', amountPaise: providerPayment.amount },
        { account: 'CUSTOMER_FUNDS_HELD', side: 'credit', amountPaise: providerPayment.amount },
      ], session, JournalModel: journalModel, EntryModel: entryModel,
    });
    if (sourceEventId) await webhookModel.updateOne({ _id: sourceEventId }, { $set: { processingState: 'processed', processedAt: now(), nextAttemptAt: null }, $inc: { attempts: 1 } }, { session });
    return paymentModel.findById(current._id).session(session);
  });

  const receiveWebhook = async ({ rawBody, signature, eventId, eventType }) => {
    await readiness();
    if (!webhookSignatureVerifier({ rawBody, signature })) throw Object.assign(new Error('Webhook signature is invalid.'), { status: 400, code: 'WEBHOOK_SIGNATURE_INVALID' });
    if (typeof eventId !== 'string' || !eventId.trim() || eventId.length > 200 || typeof eventType !== 'string' || !eventType.trim() || eventType.length > 120) throw Object.assign(new Error('Webhook event headers are invalid.'), { status: 400 });
    let parsed;
    try { parsed = JSON.parse(rawBody.toString('utf8')); } catch { throw Object.assign(new Error('Webhook body is malformed.'), { status: 400 }); }
    if (parsed?.event && parsed.event !== eventType) throw Object.assign(new Error('Webhook event type does not match the signed body.'), { status: 400 });
    const entity = parsed?.payload?.payment?.entity;
    const data = normalizedPaymentData(entity && {
      paymentId: entity.id, orderId: entity.order_id, amount: entity.amount, currency: entity.currency, status: entity.status,
    });
    const payloadHash = crypto.createHash('sha256').update(rawBody).digest('hex');
    const environment = environmentFactory();
    let event;
    try {
      [event] = await webhookModel.create([{
        provider: 'razorpay', providerEnvironment: environment, eventId, eventType,
        payloadHash, paymentData: Object.keys(data).length ? data : undefined, receivedAt: now(), processingState: 'received',
      }]);
    } catch (error) {
      if (error.code !== 11000) throw error;
      event = await webhookModel.findOne({ provider: 'razorpay', providerEnvironment: environment, eventId });
      if (event?.payloadHash !== payloadHash) throw Object.assign(new Error('Webhook event ID was replayed with different content.'), { status: 409, code: 'WEBHOOK_EVENT_CONFLICT' });
      if (event?.processingState === 'processed') return { duplicate: true, processed: true };
    }
    const processed = await processWebhookEvent(event, parsed);
    return { duplicate: false, processed };
  };

  const processWebhookEvent = async (event, parsed = null) => {
    if (!event || event.processingState === 'processed' || event.processingState === 'dead_letter') return false;
    const eventBody = parsed || { payload: { payment: { entity: event.paymentData || {} } } };
    const normalized = event.paymentData || normalizedPaymentData(eventBody?.payload?.payment?.entity);
    const isPaymentEvent = event.eventType.startsWith('payment.');
    if (!isPaymentEvent) {
      await webhookModel.updateOne({ _id: event._id, processingState: { $ne: 'processed' } }, { $set: { processingState: 'processed', processedAt: now(), nextAttemptAt: null }, $inc: { attempts: 1 } });
      return true;
    }
    if (!normalized.paymentId || !normalized.orderId || !Number.isSafeInteger(normalized.amountPaise) || !normalized.currency) {
      await webhookModel.updateOne({ _id: event._id }, { $set: { processingState: 'dead_letter', nextAttemptAt: null }, $inc: { attempts: 1 } });
      return false;
    }
    try {
      const payment = await paymentModel.findOne({ provider: 'razorpay', providerEnvironment: event.providerEnvironment, providerOrderId: normalized.orderId }).select(paymentProjection);
      if (!payment) {
        const attempts = (event.attempts || 0) + 1;
        const backoffMs = Math.min(60 * 60_000, 1000 * (2 ** Math.min(attempts, 12)));
        await webhookModel.updateOne({ _id: event._id }, { $set: { processingState: 'retry', nextAttemptAt: new Date(now().getTime() + backoffMs) }, $inc: { attempts: 1 } });
        return false;
      }
      if (normalized.amountPaise !== payment.amountPaise || normalized.currency !== payment.currency) {
        await webhookModel.updateOne({ _id: event._id }, { $set: { processingState: 'dead_letter', nextAttemptAt: null }, $inc: { attempts: 1 } });
        return false;
      }
      const authoritative = await providerFactory().payments.fetch(normalized.paymentId);
      if (authoritative?.id !== normalized.paymentId) throw Object.assign(new Error('Authoritative provider payment ID mismatch.'), { code: 'PAYMENT_PROVIDER_DETAILS_MISMATCH', terminal: true });
      assertProviderPaymentMatches({ providerPayment: authoritative, payment: { ...payment.toObject(), providerPaymentId: normalized.paymentId } });
      await processAuthoritativePayment({ payment, providerPayment: authoritative, sourceEventId: event._id, requestId: `webhook:${event.eventId}` });
      await webhookModel.updateOne({ _id: event._id, processingState: { $ne: 'processed' } }, { $set: { processingState: 'processed', processedAt: now(), nextAttemptAt: null }, $inc: { attempts: 1 } });
      return true;
    } catch (error) {
      if (error.terminal || ['PAYMENT_PROVIDER_DETAILS_MISMATCH', 'PAYMENT_PROVIDER_STATE_INVALID'].includes(error.code)) {
        await webhookModel.updateOne({ _id: event._id }, { $set: { processingState: 'dead_letter', nextAttemptAt: null }, $inc: { attempts: 1 } });
        return false;
      }
      const attempts = (event.attempts || 0) + 1;
      const backoffMs = Math.min(60 * 60_000, 1000 * (2 ** Math.min(attempts, 12)));
      await webhookModel.updateOne({ _id: event._id }, { $set: { processingState: 'retry', nextAttemptAt: new Date(now().getTime() + backoffMs) }, $inc: { attempts: 1 } });
      throw error;
    }
  };

  const getPaymentStatus = async ({ bookingId, userId }) => {
    const booking = await bookingModel.findOne({ _id: bookingId, bookedBy: userId }).select('_id status isDemoPayment');
    if (!booking) throw Object.assign(new Error('Booking not found.'), { status: 404 });
    const payments = await paymentModel.find({ booking: booking._id, bookedBy: userId }).select('state captureState amountPaise currency capturedAmountPaise refundedAmountPaise capturedAt createdAt providerEnvironment demoMethod').sort({ attempt: -1 }).lean();
    return { bookingStatus: booking.status, payments, demoPaymentAvailable: isRekhaDemoPaymentEnabled() && payments.every((payment) => payment.providerEnvironment === 'demo'), demoPaid: booking.isDemoPayment === true };
  };

  return { createOrder, verifyAndProcessPayment, receiveWebhook, processWebhookEvent, getPaymentStatus, processAuthoritativePayment };
};

export const rekhaPaymentService = createRekhaPaymentService();

export const processPendingRekhaWebhooks = async ({ batchSize = 20, now = new Date() } = {}) => {
  await assertPaymentInfrastructureReady();
  const service = rekhaPaymentService;
  // A process may stop after recording the order intent but before storing the
  // Razorpay response. Do not resubmit an ambiguous create call; fence it for
  // manual reconciliation using its persisted provider receipt.
  await RekhaPayment.updateMany(
    { state: 'order_pending', providerOrderId: null, orderCreationLeaseUntil: { $lte: now } },
    { $set: { state: 'reconciliation_required', orderCreationLeaseUntil: null } },
  );
  const due = await WebhookEvent.find({ processingState: { $in: ['received', 'retry', 'processing'] }, $or: [{ nextAttemptAt: null }, { nextAttemptAt: { $lte: now } }] }).sort({ receivedAt: 1 }).limit(batchSize);
  let processed = 0;
  for (const event of due) {
    const claimed = await WebhookEvent.findOneAndUpdate({ _id: event._id, processingState: { $in: ['received', 'retry', 'processing'] }, $or: [{ nextAttemptAt: null }, { nextAttemptAt: { $lte: now } }] }, { $set: { processingState: 'processing', nextAttemptAt: new Date(now.getTime() + 60_000) } }, { new: true });
    if (!claimed) continue;
    if (await service.processWebhookEvent(claimed)) processed += 1;
  }
  return processed;
};

export const startRekhaWebhookWorker = ({ intervalMs = Number(process.env.REKHA_WEBHOOK_WORKER_INTERVAL_MS) || 5_000 } = {}) =>
  startResilientWorkerLoop({
    name: 'Rekha webhook worker',
    task: () => processPendingRekhaWebhooks(),
    intervalMs,
  });
