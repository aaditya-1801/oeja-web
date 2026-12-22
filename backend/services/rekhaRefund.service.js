import { isRekhaDemoPaymentEnabled } from './rekhaDemoConfig.js';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import RekhaBooking from '../models/RekhaBooking.js';
import RekhaPayment from '../models/RekhaPayment.js';
import PricingConfig from '../models/PricingConfig.js';
import RefundOperation from '../models/RefundOperation.js';
import RefundAuditEvent from '../models/RefundAuditEvent.js';
import LedgerJournal from '../models/LedgerJournal.js';
import LedgerEntry from '../models/LedgerEntry.js';
import RekhaPaymentAuditEvent from '../models/RekhaPaymentAuditEvent.js';
import { appendLedgerJournal, withMongoTransaction } from './ledger.service.js';
import { getRekhaRefundProvider } from './rekhaRazorpay.service.js';
import { assertPaymentInfrastructureReady } from './paymentDatabaseReadiness.service.js';
import logger from '../utils/logger.js';
import { startResilientWorkerLoop } from '../utils/rekhaWorkerLoop.js';

const REFUND_PERCENT_BY_REASON = Object.freeze({
  cancellation_early: 'cancellationAtLeastSixHoursPercent',
  cancellation_late: 'cancellationInsideSixHoursPercent',
  cancellation_before_lock: 'scheduledBeforeLockPercent',
  cancellation_after_lock: 'scheduledAfterLockPenaltyPercent',
  ops_emergency_waiver: 'fakeQrRefundFirstPercent',
  fake_qr_refund_first: 'fakeQrRefundFirstPercent',
  helper_no_show: 'helperNoShowPercent',
  paid_unfulfilled: 'paidUnfulfilledPercent',
});
const REFUND_REASONS = Object.keys(REFUND_PERCENT_BY_REASON);
const positivePaise = (value) => Number.isSafeInteger(value) && value > 0;
const nonNegativePaise = (value) => Number.isSafeInteger(value) && value >= 0;
const addPaise = (left, right) => {
  const sum = left + right;
  if (!Number.isSafeInteger(sum)) throw new Error('Refund amount arithmetic exceeded the safe integer range.');
  return sum;
};

export const refundProviderIdentity = (operationId) => {
  const id = String(operationId);
  if (!/^[a-f\d]{24}$/i.test(id)) throw Object.assign(new Error('Refund operation identity is invalid.'), { code: 'REFUND_OPERATION_ID_INVALID' });
  const key = `rkref-${id.toLowerCase()}`;
  return { idempotencyKey: key, receipt: key };
};

export const calculatePolicyRefundAmountPaise = ({ capturedAmountPaise, booking, operation, pricingConfig }) => {
  if (!positivePaise(capturedAmountPaise) || !booking?.priceSnapshot || !operation) {
    throw Object.assign(new Error('Refund policy cannot be verified against the booking snapshot.'), { code: 'REFUND_POLICY_SNAPSHOT_INVALID' });
  }
  if (operation.booking?.toString?.() !== booking._id.toString()
    || operation.payment?.booking?.toString?.() && operation.payment.booking.toString() !== booking._id.toString()
    || operation.policyVersion !== booking.priceSnapshot.refundPolicyVersion
    || !pricingConfig
    || pricingConfig.version !== booking.priceSnapshot.pricingConfigVersion
    || pricingConfig.refundPolicy?.version !== operation.policyVersion) {
    throw Object.assign(new Error('Refund operation does not match the immutable booking refund-policy snapshot.'), { code: 'REFUND_POLICY_SNAPSHOT_MISMATCH' });
  }
  const policyField = REFUND_PERCENT_BY_REASON[operation.reason];
  if (!policyField || !REFUND_REASONS.includes(operation.reason)) {
    throw Object.assign(new Error('Refund reason is not supported by the captured policy.'), { code: 'REFUND_REASON_INVALID' });
  }
  const percentage = pricingConfig.refundPolicy[policyField] ?? (
    ['cancellation_before_lock', 'ops_emergency_waiver', 'fake_qr_refund_first'].includes(operation.reason) ? 100 : 50
  );
  if (![50, 100].includes(percentage)) throw Object.assign(new Error('Refund policy percentage is unsupported.'), { code: 'REFUND_POLICY_INVALID' });
  const expected = percentage === 100 ? capturedAmountPaise : Math.floor(capturedAmountPaise / 2);
  if (!positivePaise(expected) || operation.amountPaise !== expected) {
    throw Object.assign(new Error('Refund amount does not match the immutable policy calculation.'), { code: 'REFUND_AMOUNT_POLICY_MISMATCH' });
  }
  if (['helper_no_show', 'paid_unfulfilled', 'ops_emergency_waiver', 'fake_qr_refund_first'].includes(operation.reason) && !operation.determinationAuditEventId) {
    throw Object.assign(new Error('Operational refunds require a durable determination audit.'), { code: 'REFUND_DETERMINATION_MISSING' });
  }
  return { amountPaise: expected, percentage };
};

const retryDelay = (attempt) => Math.min(60 * 60_000, 2_000 * (2 ** Math.min(Math.max(attempt - 1, 0), 10)));
const leaseDuration = () => {
  const configured = Number(process.env.REKHA_REFUND_LEASE_MS);
  return Number.isSafeInteger(configured) && configured >= 30_000 && configured <= 180_000 ? configured : 90_000;
};
const requestIdFor = (operation, attempt) => `refund-worker:${operation._id}:${attempt}`.slice(0, 128);
const isRetryableProviderFailure = (error) => {
  const status = error?.response?.status ?? error?.statusCode;
  return !error?.terminal && (!Number.isInteger(status) || status !== 400);
};
const providerRefundShapeValid = ({ refund, payment, operation }) => Boolean(
  refund && typeof refund.id === 'string' && refund.id.trim()
  && refund.payment_id === payment.providerPaymentId
  && refund.amount === operation.amountPaise
  && refund.currency === payment.currency
);
const safeProviderId = (value) => typeof value === 'string' && /^[A-Za-z0-9_]+$/.test(value);
const providerCreatedAt = (value) => Number.isSafeInteger(value) && value > 0 ? new Date(value * 1000) : null;

export const createRekhaRefundService = ({
  providerFactory = getRekhaRefundProvider,
  operationModel = RefundOperation,
  paymentModel = RekhaPayment,
  bookingModel = RekhaBooking,
  pricingModel = PricingConfig,
  auditModel = RefundAuditEvent,
  journalModel = LedgerJournal,
  entryModel = LedgerEntry,
  paymentAuditModel = RekhaPaymentAuditEvent,
  transaction = withMongoTransaction,
  readiness = assertPaymentInfrastructureReady,
  now = () => new Date(),
  loggerImpl = logger,
} = {}) => {
  const appendAudit = async ({ operation, action, attempt, requestId, session, providerRefundId = null, outcomeCode = null }) => {
    const eventKey = `${operation._id}:${action.toLowerCase()}:${attempt}`;
    await auditModel.create([{
      refundOperation: operation._id, payment: operation.payment, booking: operation.booking,
      eventKey, action, actorType: 'SYSTEM', attempt, requestId,
      amountPaise: operation.amountPaise, providerRefundId, outcomeCode, occurredAt: now(),
    }], { session });
  };

  const cancelBooking = async ({ bookingId, patientIds, requestId }) => {
    await readiness();
    return transaction(async (session) => {
      const booking = await bookingModel.findOneAndUpdate({
        _id: bookingId,
        patient: { $in: patientIds },
        status: { $in: ['pending_payment', 'confirmed'] },
        visitStatus: { $in: ['unassigned', 'assigned', null] },
      }, { $set: { status: 'cancelled', capacityReservationState: 'releasing', expiresAt: null } }, { new: true, session });
      if (!booking) return null;

      const payments = await paymentModel.find({ booking: booking._id, captureState: 'captured' }).session(session).lean();
      for (const payment of payments) {
        const pricingConfig = await pricingModel.findOne({ version: booking.priceSnapshot?.pricingConfigVersion }).session(session).lean();
        if (!pricingConfig || pricingConfig.refundPolicy?.version !== booking.priceSnapshot?.refundPolicyVersion) {
          throw Object.assign(new Error('Refund policy snapshot is unavailable for this paid booking.'), { code: 'REFUND_POLICY_SNAPSHOT_INVALID' });
        }
        const dateParts = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(booking.date);
        const timeParts = /^([0-9]{2}):([0-9]{2})$/.exec(booking.slotStart);
        if (!dateParts || !timeParts || !Number.isInteger(booking.slotOffsetMinutes)) {
          throw Object.assign(new Error('Hospital-local appointment offset is required to determine cancellation policy.'), { code: 'REFUND_CANCELLATION_TIME_INVALID' });
        }
        let reason;
        if (booking.lockTimeAt instanceof Date || typeof booking.lockTimeAt === 'string') {
          const lockMs = new Date(booking.lockTimeAt).getTime();
          reason = now().getTime() < lockMs ? 'cancellation_before_lock' : 'cancellation_after_lock';
        } else {
          const startsAtMs = Date.UTC(Number(dateParts[1]), Number(dateParts[2]) - 1, Number(dateParts[3]), Number(timeParts[1]), Number(timeParts[2])) - (booking.slotOffsetMinutes * 60_000);
          const hoursBeforeVisit = (startsAtMs - now().getTime()) / 3_600_000;
          reason = hoursBeforeVisit >= 6 ? 'cancellation_early' : 'cancellation_late';
        }
        const policyField = REFUND_PERCENT_BY_REASON[reason];
        const percentage = pricingConfig.refundPolicy[policyField] ?? (reason === 'cancellation_before_lock' ? 100 : 50);
        if (!positivePaise(payment.capturedAmountPaise) || ![50, 100].includes(percentage)) {
          throw Object.assign(new Error('Captured amount or cancellation policy is invalid.'), { code: 'REFUND_POLICY_INVALID' });
        }
        const amountPaise = percentage === 100 ? payment.capturedAmountPaise : Math.floor(payment.capturedAmountPaise / 2);
        if (!positivePaise(amountPaise) || amountPaise > payment.capturedAmountPaise) {
          throw Object.assign(new Error('Cancellation refund amount is invalid.'), { code: 'REFUND_AMOUNT_INVALID' });
        }
        const [determination] = await paymentAuditModel.create([{
          payment: payment._id, booking: booking._id, action: 'CANCELLATION_REFUND_DETERMINED',
          sourceEventId: null, requestId: String(requestId || `cancel:${booking._id}`).slice(0, 128),
          bookingStateAtDetermination: 'cancelled', amountPaise, occurredAt: now(),
        }], { session });
        await operationModel.create([{
          payment: payment._id, booking: booking._id,
          idempotencyKey: `booking_cancel_${booking._id}_${payment._id}`,
          amountPaise, currency: 'INR', policyVersion: pricingConfig.refundPolicy.version,
          reason, determinationAuditEventId: determination._id, state: 'queued',
        }], { session });
      }
      return booking;
    });
  };

  const claimOperation = async (operationId, at) => transaction(async (session) => {
    const operation = await operationModel.findById(operationId).select('+leaseToken').session(session);
    if (!operation || ['succeeded', 'failed'].includes(operation.state)) return null;
    if (operation.nextAttemptAt && operation.nextAttemptAt > at) return null;
    if (operation.state === 'submitting' && operation.leaseUntil && operation.leaseUntil > at) return null;
    if (!['queued', 'submitting', 'provider_pending', 'unknown_reconcile'].includes(operation.state)) return null;

    const payment = await paymentModel.findById(operation.payment).session(session);
    const booking = await bookingModel.findById(operation.booking).session(session);
    if (!payment || !booking || !payment.booking.equals(booking._id) || !operation.booking.equals(booking._id)) {
      throw Object.assign(new Error('Refund operation booking association is invalid.'), { code: 'REFUND_BOOKING_ASSOCIATION_INVALID', terminal: true });
    }
    if (payment.captureState !== 'captured' || !safeProviderId(payment.providerPaymentId)
      || !positivePaise(payment.capturedAmountPaise) || payment.currency !== 'INR') {
      throw Object.assign(new Error('Only an authoritative captured Rekha payment can be refunded.'), { code: 'REFUND_PAYMENT_NOT_CAPTURED', terminal: true });
    }
    const pricingConfig = await pricingModel.findOne({ version: booking.priceSnapshot?.pricingConfigVersion }).session(session).lean();
    calculatePolicyRefundAmountPaise({ capturedAmountPaise: payment.capturedAmountPaise, booking, operation, pricingConfig });

    const priorAttempt = operation.attempts || 0;
    const attempt = priorAttempt + 1;
    const leaseToken = crypto.randomUUID();
    const leaseUntil = new Date(at.getTime() + leaseDuration());
    if (operation.state === 'queued') {
      const reserved = payment.refundReservedAmountPaise ?? 0;
      const refunded = payment.refundedAmountPaise ?? 0;
      if (!nonNegativePaise(reserved) || !nonNegativePaise(refunded)
        || addPaise(addPaise(reserved, refunded), operation.amountPaise) > payment.capturedAmountPaise) {
        throw Object.assign(new Error('Refund amount exceeds the payment’s remaining captured balance.'), { code: 'REFUND_REMAINING_BALANCE_EXCEEDED', terminal: true });
      }
      const reservedPayment = await paymentModel.updateOne({
        _id: payment._id,
        captureState: 'captured',
        providerPaymentId: payment.providerPaymentId,
        capturedAmountPaise: payment.capturedAmountPaise,
        $expr: { $lte: [
          { $add: [
            { $ifNull: ['$refundedAmountPaise', 0] },
            { $ifNull: ['$refundReservedAmountPaise', 0] },
            operation.amountPaise,
          ] },
          '$capturedAmountPaise',
        ] },
      }, { $inc: { refundReservedAmountPaise: operation.amountPaise }, $set: { state: 'refund_pending' } }, { session });
      if (reservedPayment.modifiedCount !== 1) throw Object.assign(new Error('Another refund has reserved the remaining payment balance.'), { code: 'REFUND_REMAINING_BALANCE_EXCEEDED', terminal: true });
    } else {
      const alreadyReserved = await operationModel.exists({ _id: operation._id, state: { $in: ['submitting', 'provider_pending', 'unknown_reconcile'] } }).session(session);
      if (!alreadyReserved) return null;
    }

    const previousState = operation.state;
    const claimed = await operationModel.updateOne({
      _id: operation._id,
      state: previousState,
      ...(previousState === 'submitting' ? { $or: [{ leaseUntil: null }, { leaseUntil: { $lte: at } }, { leaseUntil: { $exists: false } }] } : {}),
      ...(previousState !== 'submitting' ? { $or: [{ nextAttemptAt: null }, { nextAttemptAt: { $lte: at } }, { nextAttemptAt: { $exists: false } }] } : {}),
    }, { $set: { state: 'submitting', leaseToken, leaseUntil, nextAttemptAt: null }, $inc: { attempts: 1 } }, { session });
    if (claimed.modifiedCount !== 1) {
      if (previousState === 'queued') await paymentModel.updateOne({ _id: payment._id }, { $inc: { refundReservedAmountPaise: -operation.amountPaise } }, { session });
      return null;
    }
    const claimedOperation = { ...operation.toObject(), state: 'submitting', leaseToken, leaseUntil, attempts: attempt };
    await appendAudit({
      operation: claimedOperation,
      action: previousState === 'queued' ? 'CLAIMED' : 'RECONCILIATION_CLAIMED',
      attempt, requestId: requestIdFor(claimedOperation, attempt), session,
      providerRefundId: operation.providerRefundId,
    });
    return claimedOperation;
  });

  const finalize = async ({ operation, leaseToken, refund, status }) => transaction(async (session) => {
    const current = await operationModel.findOne({ _id: operation._id, state: 'submitting', leaseToken }).session(session);
    if (!current) return { staleLease: true };
    const payment = await paymentModel.findById(current.payment).session(session);
    if (!payment || payment.captureState !== 'captured' || !payment.providerPaymentId) throw new Error('Captured payment disappeared during refund reconciliation.');
    const receivedRefundId = refund?.id || current.providerRefundId;
    if (receivedRefundId && !safeProviderId(receivedRefundId)) throw new Error('Razorpay returned an invalid refund reference.');
    const expectedProviderRefundId = current.providerRefundId;
    if (expectedProviderRefundId && receivedRefundId && expectedProviderRefundId !== receivedRefundId) {
      throw Object.assign(new Error('Razorpay refund identity conflicts with the stored provider reference.'), { code: 'REFUND_PROVIDER_ID_CONFLICT' });
    }
    const shapeValid = refund ? providerRefundShapeValid({ refund, payment, operation: current }) : false;
    if (refund && !shapeValid) {
      return scheduleRetry({ operation: current, leaseToken, state: 'unknown_reconcile', code: 'PROVIDER_REFUND_DETAILS_MISMATCH', providerRefundId: receivedRefundId, session });
    }

    if (status === 'pending') {
      await operationModel.updateOne({ _id: current._id, state: 'submitting', leaseToken }, {
        $set: {
          state: 'provider_pending', providerRefundId: receivedRefundId,
          providerRefundStatus: 'pending', providerRefundCreatedAt: providerCreatedAt(refund?.created_at) || current.providerRefundCreatedAt,
          leaseToken: null, leaseUntil: null, nextAttemptAt: new Date(now().getTime() + retryDelay(current.attempts || 1)), lastFailureCode: null,
        },
      }, { session });
      await appendAudit({ operation: current, action: 'PROVIDER_ACCEPTED', attempt: current.attempts || 1, requestId: requestIdFor(current, current.attempts || 1), session, providerRefundId: receivedRefundId });
      return { pending: true };
    }

    if (status === 'failed') {
      const remainingReservation = Math.max(0, (payment.refundReservedAmountPaise || 0) - current.amountPaise);
      const restoredPaymentState = remainingReservation > 0 ? 'refund_pending'
        : (payment.refundedAmountPaise || 0) > 0 ? 'partially_refunded' : 'captured';
      const released = await paymentModel.updateOne({
        _id: payment._id, captureState: 'captured', providerPaymentId: payment.providerPaymentId,
        $expr: { $gte: [{ $ifNull: ['$refundReservedAmountPaise', 0] }, current.amountPaise] },
      }, { $inc: { refundReservedAmountPaise: -current.amountPaise }, $set: { state: restoredPaymentState } }, { session });
      if (released.modifiedCount !== 1) throw new Error('Refund reservation could not be released after provider failure.');
      await operationModel.updateOne({ _id: current._id, state: 'submitting', leaseToken }, {
        $set: {
          state: 'failed', providerRefundId: receivedRefundId, providerRefundStatus: 'failed',
          providerRefundCreatedAt: providerCreatedAt(refund?.created_at) || current.providerRefundCreatedAt,
          completedAt: now(), leaseToken: null, leaseUntil: null, nextAttemptAt: null, lastFailureCode: 'PROVIDER_REFUND_FAILED',
        },
      }, { session });
      await appendAudit({ operation: current, action: 'FAILED', attempt: current.attempts || 1, requestId: requestIdFor(current, current.attempts || 1), session, providerRefundId: receivedRefundId, outcomeCode: 'PROVIDER_REFUND_FAILED' });
      return { failed: true };
    }

    if (status !== 'processed' || !refund || !shapeValid || !receivedRefundId) {
      return scheduleRetry({ operation: current, leaseToken, state: 'unknown_reconcile', code: 'PROVIDER_REFUND_STATUS_UNCONFIRMED', providerRefundId: receivedRefundId, session });
    }

    const newRefundedAmount = addPaise(payment.refundedAmountPaise || 0, current.amountPaise);
    const remainingReservation = Math.max(0, (payment.refundReservedAmountPaise || 0) - current.amountPaise);
    const nextPaymentState = remainingReservation > 0 ? 'refund_pending'
      : newRefundedAmount === payment.capturedAmountPaise ? 'refunded'
        : newRefundedAmount > 0 ? 'partially_refunded' : 'captured';
    const released = await paymentModel.updateOne({
      _id: payment._id, captureState: 'captured', providerPaymentId: payment.providerPaymentId,
      $expr: {
        $and: [
          { $gte: [{ $ifNull: ['$refundReservedAmountPaise', 0] }, current.amountPaise] },
          { $lte: [{ $add: [{ $ifNull: ['$refundedAmountPaise', 0] }, current.amountPaise] }, '$capturedAmountPaise'] },
        ],
      },
    }, {
      $inc: { refundReservedAmountPaise: -current.amountPaise, refundedAmountPaise: current.amountPaise },
      $set: { state: nextPaymentState },
    }, { session });
    if (released.modifiedCount !== 1) throw Object.assign(new Error('Refund would exceed the remaining captured payment balance.'), { code: 'REFUND_REMAINING_BALANCE_EXCEEDED' });

    await operationModel.updateOne({ _id: current._id, state: 'submitting', leaseToken }, {
      $set: {
        state: 'succeeded', providerRefundId: receivedRefundId, providerRefundStatus: 'processed',
        providerRefundCreatedAt: providerCreatedAt(refund.created_at), completedAt: now(),
        leaseToken: null, leaseUntil: null, nextAttemptAt: null, lastFailureCode: null,
      },
    }, { session });
    await appendLedgerJournal({
      journal: {
        sourceType: 'refund', sourceId: String(current._id), booking: current.booking, payment: current.payment,
        amountPaise: current.amountPaise, currency: 'INR', state: 'posted', postedAt: now(),
      },
      entries: [
        { account: 'CUSTOMER_FUNDS_HELD', side: 'debit', amountPaise: current.amountPaise },
        { account: 'RAZORPAY_CLEARING', side: 'credit', amountPaise: current.amountPaise },
      ], session, JournalModel: journalModel, EntryModel: entryModel,
    });
    await appendAudit({ operation: current, action: 'COMPLETED', attempt: current.attempts || 1, requestId: requestIdFor(current, current.attempts || 1), session, providerRefundId: receivedRefundId });
    return { completed: true, providerRefundId: receivedRefundId, refundedAmountPaise: newRefundedAmount };
  });

  const scheduleRetry = async ({ operation, leaseToken, state = 'unknown_reconcile', code, providerRefundId = null, session = null }) => {
    const attempt = operation.attempts || 1;
    const delay = retryDelay(attempt);
    const update = {
      state, leaseToken: null, leaseUntil: null, nextAttemptAt: new Date(now().getTime() + delay), lastFailureCode: code,
      ...(providerRefundId ? { providerRefundId } : {}),
      ...(state === 'unknown_reconcile' ? { providerRefundStatus: null } : {}),
    };
    await operationModel.updateOne({ _id: operation._id, state: 'submitting', leaseToken }, { $set: update }, { session });
    await appendAudit({ operation, action: 'RETRY_SCHEDULED', attempt, requestId: requestIdFor(operation, attempt), session, providerRefundId, outcomeCode: code });
    return { retryScheduled: true, nextAttemptAt: update.nextAttemptAt };
  };

  const failDefinitively = async ({ operation, leaseToken, code }) => transaction(async (session) => {
    const current = await operationModel.findOne({ _id: operation._id, state: 'submitting', leaseToken }).session(session);
    if (!current) return { staleLease: true };
    const payment = await paymentModel.findById(current.payment).session(session);
    if (payment) {
      const remainingReservation = Math.max(0, (payment.refundReservedAmountPaise || 0) - current.amountPaise);
      const restoredPaymentState = remainingReservation > 0 ? 'refund_pending'
        : (payment.refundedAmountPaise || 0) > 0 ? 'partially_refunded' : 'captured';
      const released = await paymentModel.updateOne({ _id: payment._id, captureState: 'captured', $expr: { $gte: [{ $ifNull: ['$refundReservedAmountPaise', 0] }, current.amountPaise] } }, {
        $inc: { refundReservedAmountPaise: -current.amountPaise }, $set: { state: restoredPaymentState },
      }, { session });
      if (released.modifiedCount !== 1) throw new Error('Refund reservation could not be released after a definitive provider rejection.');
    }
    await operationModel.updateOne({ _id: current._id, state: 'submitting', leaseToken }, {
      $set: { state: 'failed', leaseToken: null, leaseUntil: null, nextAttemptAt: null, lastFailureCode: code, completedAt: now() },
    }, { session });
    await appendAudit({ operation: current, action: 'FAILED', attempt: current.attempts || 1, requestId: requestIdFor(current, current.attempts || 1), session, outcomeCode: code });
    return { failed: true };
  });

  const reconcileOne = async (claimed) => {
    const payment = await paymentModel.findById(claimed.payment).lean();
    if (!payment || payment.captureState !== 'captured' || !safeProviderId(payment.providerPaymentId)) {
      return failDefinitively({ operation: claimed, leaseToken: claimed.leaseToken, code: 'PAYMENT_NOT_CAPTURED' });
    }
    if (payment.providerEnvironment === 'demo') {
      if (!isRekhaDemoPaymentEnabled()) return scheduleRetry({ operation: claimed, leaseToken: claimed.leaseToken, code: 'DEMO_REFUND_NOT_ENABLED' });
      return finalize({
        operation: claimed, leaseToken: claimed.leaseToken, status: 'processed',
        refund: { id: 'rfnd_rekha_demo_' + String(claimed._id), payment_id: payment.providerPaymentId,
          amount: claimed.amountPaise, currency: payment.currency, status: 'processed',
          created_at: Math.floor(now().getTime() / 1000) },
      });
    }
    let provider;
    try { provider = providerFactory(); }
    catch (error) {
      if (isRetryableProviderFailure(error)) return scheduleRetry({ operation: claimed, leaseToken: claimed.leaseToken, code: 'PROVIDER_NOT_READY' });
      return failDefinitively({ operation: claimed, leaseToken: claimed.leaseToken, code: error.code || 'PROVIDER_NOT_READY' });
    }
    const { idempotencyKey, receipt } = refundProviderIdentity(claimed._id);
    let discovered = null;
    let authoritativeFetched = false;
    try {
      if (claimed.providerRefundId) {
        discovered = await provider.fetchRefund({ paymentId: payment.providerPaymentId, refundId: claimed.providerRefundId });
        authoritativeFetched = true;
      } else {
        const refunds = await provider.listRefunds({ paymentId: payment.providerPaymentId });
        const matches = refunds.filter((refund) => refund?.receipt === receipt);
        if (matches.length > 1) {
          return scheduleRetry({ operation: claimed, leaseToken: claimed.leaseToken, code: 'DUPLICATE_PROVIDER_REFUND_MATCHES' });
        }
        if (matches.length === 1) discovered = matches[0];
      }

      if (!discovered) {
        const response = await provider.createRefund({
          paymentId: payment.providerPaymentId, amountPaise: claimed.amountPaise, idempotencyKey, receipt,
        });
        if (!safeProviderId(response?.id)) {
          return scheduleRetry({ operation: claimed, leaseToken: claimed.leaseToken, code: 'PROVIDER_REFUND_RESPONSE_AMBIGUOUS' });
        }
        discovered = await provider.fetchRefund({ paymentId: payment.providerPaymentId, refundId: response.id });
        authoritativeFetched = true;
      } else if (!safeProviderId(discovered.id)) {
        throw Object.assign(new Error('Razorpay refund list contained an invalid reference.'), { code: 'PROVIDER_REFUND_REFERENCE_INVALID' });
      } else if (!authoritativeFetched) {
        // A list result is used only to discover the identifier; completion is
        // gated on a direct authoritative fetch below.
        discovered = await provider.fetchRefund({ paymentId: payment.providerPaymentId, refundId: discovered.id });
        authoritativeFetched = true;
      }
    } catch (error) {
      if (isRetryableProviderFailure(error)) {
        loggerImpl.warn('Rekha refund provider call requires reconciliation', { refundOperationId: String(claimed._id), code: error.code || `HTTP_${error.response?.status || 'NETWORK'}` });
        return scheduleRetry({ operation: claimed, leaseToken: claimed.leaseToken, code: error.response?.status === 409 ? 'PROVIDER_REQUEST_IN_PROGRESS' : 'PROVIDER_OUTCOME_AMBIGUOUS' });
      }
      loggerImpl.error('Rekha refund provider rejected an operation', { refundOperationId: String(claimed._id), statusCode: error.response?.status, code: error.code || 'PROVIDER_REJECTED' });
      return failDefinitively({ operation: claimed, leaseToken: claimed.leaseToken, code: error.code || `PROVIDER_REJECTED_${error.response?.status || 'UNKNOWN'}` });
    }

    const state = discovered?.status === 'processed' ? 'processed'
      : discovered?.status === 'failed' ? 'failed'
        : ['pending', 'created', 'processing', 'queued'].includes(discovered?.status) ? 'pending' : 'unknown';
    if (state === 'unknown') return scheduleRetry({ operation: claimed, leaseToken: claimed.leaseToken, code: 'PROVIDER_REFUND_STATUS_UNKNOWN', providerRefundId: safeProviderId(discovered?.id) ? discovered.id : null });
    // Database finalization errors deliberately escape this catch. A failed
    // transaction must not be misclassified as a provider rejection or release
    // reserved funds; the lease will expire and reconciliation will retry.
    return finalize({ operation: claimed, leaseToken: claimed.leaseToken, refund: discovered, status: state });
  };

  const processOne = async ({ operationId, at = now() }) => {
    const claimed = await claimOperation(operationId, at);
    if (!claimed) return { claimed: false };
    return reconcileOne(claimed);
  };

  const processDue = async ({ at = now(), batchSize = 25 } = {}) => {
    await readiness();
    const due = await operationModel.find({
      state: { $in: ['queued', 'submitting', 'provider_pending', 'unknown_reconcile'] },
      $and: [
        { $or: [{ nextAttemptAt: null }, { nextAttemptAt: { $exists: false } }, { nextAttemptAt: { $lte: at } }] },
        { $or: [{ state: { $ne: 'submitting' } }, { leaseUntil: null }, { leaseUntil: { $exists: false } }, { leaseUntil: { $lte: at } }] },
      ],
    }).select('_id').sort({ createdAt: 1 }).limit(batchSize).lean();
    let processed = 0;
    for (const { _id } of due) {
      try {
        const result = await processOne({ operationId: _id, at });
        if (result.claimed !== false) processed += 1;
      } catch (error) {
        loggerImpl.error('Rekha refund reconciliation failed safely', { refundOperationId: String(_id), code: error.code, errorName: error.name });
      }
    }
    return processed;
  };

  return { cancelBooking, processDue, processOne };
};

export const rekhaRefundService = createRekhaRefundService();
export const processDueRekhaRefunds = (...args) => rekhaRefundService.processDue(...args);
export const cancelRekhaBookingWithRefundDetermination = (...args) => rekhaRefundService.cancelBooking(...args);

export const startRekhaRefundWorker = ({ intervalMs = Number(process.env.REKHA_REFUND_WORKER_INTERVAL_MS) || 5_000 } = {}) =>
  startResilientWorkerLoop({
    name: 'Rekha refund worker',
    task: () => processDueRekhaRefunds(),
    intervalMs,
  });
