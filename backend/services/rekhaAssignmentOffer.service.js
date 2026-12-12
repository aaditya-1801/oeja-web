import { canServeRekhaService } from './rekhaServiceAccess.js';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import Helper from '../models/Helper.js';
import User from '../models/User.js';
import RekhaBooking from '../models/RekhaBooking.js';
import RekhaPayment from '../models/RekhaPayment.js';
import RekhaAssignmentOffer from '../models/RekhaAssignmentOffer.js';
import RekhaOperationsAlert from '../models/RekhaOperationsAlert.js';
import RekhaPaymentAuditEvent from '../models/RekhaPaymentAuditEvent.js';
import RefundOperation from '../models/RefundOperation.js';
import { acceptConfirmedBookingInSession, withVisitTransaction } from './rekhaVisit.service.js';
import { assertMeetingCodeConfigured } from './rekhaMeetingCode.service.js';
import { assertRekhaIndexesReady } from './rekhaDatabaseReadiness.service.js';
import logger from '../utils/logger.js';
import { startResilientWorkerLoop } from '../utils/rekhaWorkerLoop.js';

export const REKHA_ASSIGNMENT_OFFER_TTL_MS = 3 * 60 * 1000;
export const MAX_REKHA_ASSIGNMENT_OFFERS = 3;
const NO_HELPER_RETRY_MS = 60 * 1000;
const requestIdOrUuid = (value) => typeof value === 'string' && /^[A-Za-z0-9._:-]{1,128}$/.test(value) ? value : crypto.randomUUID();
const assignmentConflict = (message) => Object.assign(new Error(message), { code: 'REKHA_ASSIGNMENT_CONFLICT' });
const bookingStartInstant = (booking) => {
  if (!Number.isInteger(booking.slotOffsetMinutes) || typeof booking.date !== 'string' || typeof booking.slotStart !== 'string') return null;
  const [year, month, day] = booking.date.split('-').map(Number);
  const [hour, minute] = booking.slotStart.split(':').map(Number);
  return new Date(Date.UTC(year, month - 1, day, hour, minute) - booking.slotOffsetMinutes * 60_000);
};

export const createRekhaAssignmentOfferService = ({
  bookingModel = RekhaBooking,
  paymentModel = RekhaPayment,
  helperModel = Helper,
  userModel = User,
  offerModel = RekhaAssignmentOffer,
  operationsAlertModel = RekhaOperationsAlert,
  paymentAuditModel = RekhaPaymentAuditEvent,
  refundModel = RefundOperation,
  transaction = withVisitTransaction,
  assignBookingInSession = acceptConfirmedBookingInSession,
  readiness = assertRekhaIndexesReady,
  now = () => new Date(),
  loggerImpl = logger,
} = {}) => {
  const capturedPaymentFor = (bookingId, session) => paymentModel.findOne({
    booking: bookingId, state: 'captured', captureState: 'captured',
  }).session(session).lean();

  const activeHelperIds = async (excludedIds, serviceType, session) => {
    const helpers = await helperModel.find({
      verificationStatus: 'Approved', _id: { $nin: excludedIds },
    }).select('_id user approvedServices approvedServicesExplicit createdAt').sort({ createdAt: 1, _id: 1 }).session(session).lean();
    if (!helpers.length) return [];
    const activeUsers = await userModel.find({
      _id: { $in: helpers.map(({ user }) => user) }, role: 'Helper', status: 'Approved', isActive: { $ne: false },
    }).select('_id').session(session).lean();
    const activeIds = new Set(activeUsers.map(({ _id }) => _id.toString()));
    return helpers.filter((helper) => activeIds.has(helper.user?.toString()) && canServeRekhaService(helper, serviceType));
  };

  const queueForRetry = async (booking, session, at) => bookingModel.updateOne({
    _id: booking._id, status: 'confirmed', capacityReservationState: 'held', helper: null,
    assignmentState: 'pending', activeAssignmentOffer: null,
  }, { $set: { assignmentNextActionAt: new Date(at.getTime() + NO_HELPER_RETRY_MS) } }, { session });

  const exhaustBooking = async ({ booking, payment, session, requestId, at }) => {
    const changed = await bookingModel.updateOne({
      _id: booking._id, status: 'confirmed', capacityReservationState: 'held', helper: null,
      assignmentState: 'pending', assignmentOfferCount: MAX_REKHA_ASSIGNMENT_OFFERS,
      activeAssignmentOffer: null,
    }, { $set: {
      status: 'unfulfilled', assignmentState: 'unfulfilled', assignmentNextActionAt: null,
      capacityReservationState: 'releasing', reservationLeaseUntil: null,
      reservationFailureCode: 'HELPER_OFFERS_EXHAUSTED',
    } }, { session });
    if (changed.modifiedCount !== 1) throw assignmentConflict('Booking state changed while assignment offers were exhausted.');

    await operationsAlertModel.create([{
      booking: booking._id, type: 'ASSIGNMENT_OFFERS_EXHAUSTED', requestId,
      offerCount: MAX_REKHA_ASSIGNMENT_OFFERS, occurredAt: at,
    }], { session });

    // Paid but unfulfilled bookings already have a versioned full-refund policy.
    // Queue the audited determination for the durable refund executor.
    const [auditEvent] = await paymentAuditModel.create([{
      payment: payment._id, booking: booking._id, action: 'ASSIGNMENT_EXHAUSTED_REFUND_DETERMINED',
      sourceEventId: null, requestId, bookingStateAtDetermination: 'unfulfilled',
      amountPaise: payment.capturedAmountPaise, occurredAt: at,
    }], { session });
    await refundModel.create([{
      payment: payment._id, booking: booking._id,
      idempotencyKey: `assignment_exhausted_${payment._id}`,
      amountPaise: payment.capturedAmountPaise, currency: payment.currency,
      policyVersion: booking.priceSnapshot.refundPolicyVersion,
      reason: 'paid_unfulfilled', determinationAuditEventId: auditEvent._id, state: 'queued',
    }], { session });
    return { exhausted: true };
  };

  const offerNextInSession = async ({ booking, session, requestId, at }) => {
    if (!booking || booking.status !== 'confirmed' || booking.capacityReservationState !== 'held'
      || booking.helper || booking.assignmentState !== 'pending' || booking.activeAssignmentOffer) return { offered: false };

    const payment = await capturedPaymentFor(booking._id, session);
    if (!payment) {
      await queueForRetry(booking, session, at);
      return { offered: false, waitingForCapturedPayment: true };
    }

    const previousOffers = await offerModel.find({ booking: booking._id }).select('helper sequence').session(session).lean();
    if (previousOffers.length >= MAX_REKHA_ASSIGNMENT_OFFERS) {
      return exhaustBooking({ booking, payment, session, requestId, at });
    }

    const excluded = previousOffers.map(({ helper }) => helper);
    const excludedSet = new Set(excluded.map((id) => id.toString()));
    let nextHelper = null;
    // Blueprint Slide 2 & 10: If Booker chose a specific worker, offer to them first!
    if (booking.selectedHelper && !excludedSet.has(booking.selectedHelper.toString())) {
      const preferred = await helperModel.findOne({
        _id: booking.selectedHelper,
        verificationStatus: 'Approved',
      }).select('_id user approvedServices approvedServicesExplicit').session(session).lean();
      if (canServeRekhaService(preferred, booking.serviceType)) {
        const activeUser = await userModel.findOne({
          _id: preferred.user,
          role: 'Helper',
          status: 'Approved',
          isActive: { $ne: false },
        }).select('_id').session(session).lean();
        if (activeUser) nextHelper = preferred;
      }
    }
    if (!nextHelper) {
      const candidates = await activeHelperIds(excluded, booking.serviceType, session);
      nextHelper = candidates[0];
    }
    if (!nextHelper) {
      await queueForRetry(booking, session, at);
      return { offered: false, waitingForEligibleHelper: true };
    }

    const sequence = previousOffers.length + 1;
    assertMeetingCodeConfigured();
    const offeredAt = at;
    const expiresAt = new Date(offeredAt.getTime() + REKHA_ASSIGNMENT_OFFER_TTL_MS);
    const offerId = new mongoose.Types.ObjectId();
    const changed = await bookingModel.updateOne({
      _id: booking._id, status: 'confirmed', capacityReservationState: 'held', helper: null,
      assignmentState: 'pending', assignmentOfferCount: previousOffers.length,
      $or: [{ activeAssignmentOffer: null }, { activeAssignmentOffer: { $exists: false } }],
    }, { $set: {
      assignmentState: 'offered', assignmentOfferCount: sequence, activeAssignmentOffer: offerId,
      assignmentNextActionAt: expiresAt, assignmentRequestId: requestId,
    } }, { session });
    if (changed.modifiedCount !== 1) throw assignmentConflict('Another worker advanced this booking assignment first.');
    await offerModel.create([{
      _id: offerId, booking: booking._id, helper: nextHelper._id, sequence, state: 'offered',
      offeredAt, expiresAt, requestId,
    }], { session });
    return { offered: true, offerId, helperId: nextHelper._id, sequence, expiresAt };
  };

  const advanceBooking = async ({ bookingId, requestId, at = now() }) => transaction(async (session) => {
    let booking = await bookingModel.findById(bookingId).session(session).lean();
    if (!booking || booking.status !== 'confirmed' || booking.capacityReservationState !== 'held' || booking.helper) return { advanced: false };
    const normalizedRequestId = requestIdOrUuid(requestId || booking.assignmentRequestId);
    if (booking.assignmentState === 'pending') {
      if (booking.assignmentNextActionAt && booking.assignmentNextActionAt > at) return { advanced: false, scheduled: true };
      const result = await offerNextInSession({ booking, session, requestId: normalizedRequestId, at });
      return { advanced: true, ...result };
    }
    if (booking.assignmentState !== 'offered' || !booking.activeAssignmentOffer) return { advanced: false };

    const activeOffer = await offerModel.findOne({
      _id: booking.activeAssignmentOffer, booking: booking._id, state: 'offered',
    }).session(session).lean();
    if (!activeOffer) throw assignmentConflict('Active booking offer record is missing; manual reconciliation is required.');
    if (activeOffer.expiresAt > at) return { advanced: false, scheduled: true };
    const expired = await offerModel.updateOne({
      _id: activeOffer._id, booking: booking._id, state: 'offered', expiresAt: { $lte: at },
    }, { $set: { state: 'expired', respondedAt: at } }, { session });
    if (expired.modifiedCount !== 1) return { advanced: false };
    const reset = await bookingModel.updateOne({
      _id: booking._id, status: 'confirmed', capacityReservationState: 'held', helper: null,
      assignmentState: 'offered', activeAssignmentOffer: activeOffer._id,
    }, { $set: {
      assignmentState: 'pending', activeAssignmentOffer: null,
      assignmentNextActionAt: at, assignmentRequestId: normalizedRequestId,
    } }, { session });
    if (reset.modifiedCount !== 1) throw assignmentConflict('Booking changed while expiring its Helper offer.');
    booking = { ...booking, assignmentState: 'pending', activeAssignmentOffer: null, assignmentNextActionAt: at };
    const result = await offerNextInSession({ booking, session, requestId: normalizedRequestId, at });
    return { advanced: true, expiredOfferId: activeOffer._id, ...result };
  });

  const assertHelperEligible = async (helperId, session) => {
    const helper = await helperModel.findOne({ _id: helperId, verificationStatus: 'Approved' }).session(session).lean();
    if (!helper) throw assignmentConflict('Only an approved Helper may respond to an assignment offer.');
    const user = await userModel.findOne({ _id: helper.user, role: 'Helper', status: 'Approved', isActive: { $ne: false } }).select('_id').session(session).lean();
    if (!user) throw assignmentConflict('This Helper account is not active.');
    return helper;
  };

  const acceptOffer = async ({ bookingId, helperId, actorUserId, requestId }) => transaction(async (session) => {
    const helper = await assertHelperEligible(helperId, session);
    const acceptedAt = now();
    const booking = await bookingModel.findOne({
      _id: bookingId, status: 'confirmed', capacityReservationState: 'held', helper: null,
      assignmentState: 'offered', assignmentNextActionAt: { $gt: acceptedAt },
    }).session(session).lean();
    if (!booking) {
      const alreadyAccepted = await bookingModel.exists({ _id: bookingId, helper: helperId, status: 'confirmed', assignmentState: 'assigned' }).session(session);
      if (alreadyAccepted) return { alreadyAssigned: true };
      throw assignmentConflict('There is no active offer for this Helper, or the offer has expired.');
    }
    const payment = await capturedPaymentFor(booking._id, session);
    if (!payment) throw assignmentConflict('The booking has no authoritative captured payment.');
    const startsAt = bookingStartInstant(booking);
    if (!startsAt || startsAt <= acceptedAt) throw assignmentConflict('This visit has already started or its time could not be verified.');
    const offer = await offerModel.findOne({
      _id: booking.activeAssignmentOffer, booking: booking._id, helper: helperId,
      state: 'offered', expiresAt: { $gt: acceptedAt },
    }).session(session).lean();
    if (!offer) throw assignmentConflict('There is no active offer for this Helper, or the offer has expired.');

    if (!canServeRekhaService(helper, booking.serviceType)) {
      throw assignmentConflict('This worker is no longer approved for the requested service.');
    }
    // Serialize offer acceptance with worker permission and sign-in changes.
    await helperModel.updateOne({ _id: helperId }, { $inc: { __v: 1 } }, { session, timestamps: false });
    await assignBookingInSession({ bookingId, helperId, actorUserId, requestId, now: () => acceptedAt, session });
    const accepted = await offerModel.updateOne({
      _id: offer._id, booking: booking._id, helper: helperId, state: 'offered', expiresAt: { $gt: acceptedAt },
    }, { $set: { state: 'accepted', respondedAt: acceptedAt, respondedByUser: actorUserId } }, { session });
    if (accepted.modifiedCount !== 1) throw assignmentConflict('Another request changed this offer first.');
    const assigned = await bookingModel.updateOne({
      _id: booking._id, helper: helperId, status: 'confirmed', assignmentState: 'offered', activeAssignmentOffer: offer._id,
    }, { $set: { assignmentState: 'assigned', workerAcceptedAt: acceptedAt, activeAssignmentOffer: null, assignmentNextActionAt: null } }, { session });
    if (assigned.modifiedCount !== 1) throw assignmentConflict('Booking assignment state could not be finalized.');
    return { alreadyAssigned: false, offerId: offer._id };
  });

  const declineOffer = async ({ bookingId, helperId, actorUserId, requestId }) => transaction(async (session) => {
    await assertHelperEligible(helperId, session);
    const at = now();
    const booking = await bookingModel.findOne({
      _id: bookingId, status: 'confirmed', capacityReservationState: 'held', helper: null,
      assignmentState: 'offered', activeAssignmentOffer: { $ne: null }, assignmentNextActionAt: { $gt: at },
    }).session(session).lean();
    if (!booking) throw assignmentConflict('There is no active offer for this Helper, or the offer has expired.');
    const offer = await offerModel.findOne({
      _id: booking.activeAssignmentOffer, booking: booking._id, helper: helperId,
      state: 'offered', expiresAt: { $gt: at },
    }).session(session).lean();
    if (!offer) throw assignmentConflict('There is no active offer for this Helper, or the offer has expired.');
    const changed = await offerModel.updateOne({ _id: offer._id, state: 'offered', expiresAt: { $gt: at } }, {
      $set: { state: 'declined', respondedAt: at, respondedByUser: actorUserId },
    }, { session });
    if (changed.modifiedCount !== 1) throw assignmentConflict('Another request changed this offer first.');
    const normalizedRequestId = requestIdOrUuid(requestId);
    const released = await bookingModel.updateOne({
      _id: booking._id, status: 'confirmed', helper: null, assignmentState: 'offered', activeAssignmentOffer: offer._id,
    }, { $set: { assignmentState: 'pending', activeAssignmentOffer: null, assignmentNextActionAt: at, assignmentRequestId: normalizedRequestId } }, { session });
    if (released.modifiedCount !== 1) throw assignmentConflict('Booking changed while declining its Helper offer.');
    const next = await offerNextInSession({
      booking: { ...booking, assignmentState: 'pending', activeAssignmentOffer: null, assignmentNextActionAt: at },
      session, requestId: normalizedRequestId, at,
    });
    return { declined: true, ...next };
  });

  const listActiveOffers = async ({ helperId, at = now(), limit = 50 }) => {
    const helper = await helperModel.findOne({ _id: helperId, verificationStatus: 'Approved' })
      .select('approvedServices approvedServicesExplicit').lean();
    if (!helper) return [];
    const offers = await offerModel.find({ helper: helperId, state: 'offered', expiresAt: { $gt: at } })
      .sort({ offeredAt: 1 }).limit(limit).populate({
        path: 'booking',
        select: 'hospital manualHospital.name manualHospital.address.city manualHospital.address.state department date slotStart slotOffsetMinutes durationCode durationMinutes status capacityReservationState assignmentState serviceType',
        populate: { path: 'hospital', select: 'name address timeZone gates' },
      }).lean();
    return offers.filter((offer) => offer.booking?.status === 'confirmed'
      && offer.booking.capacityReservationState === 'held'
      && offer.booking.assignmentState === 'offered'
      && canServeRekhaService(helper, offer.booking.serviceType)).map((offer) => ({
      offerId: offer._id,
      sequence: offer.sequence,
      offeredAt: offer.offeredAt,
      expiresAt: offer.expiresAt,
      _id: offer.booking._id,
      hospital: offer.booking.manualHospital || offer.booking.hospital,
      department: offer.booking.department,
      date: offer.booking.date,
      slotStart: offer.booking.slotStart,
      durationCode: offer.booking.durationCode,
      durationMinutes: offer.booking.durationMinutes,
      status: offer.booking.status,
      visitStatus: offer.booking.visitStatus,
    }));
  };

  const processDueOffers = async ({ at = now(), limit = 100 } = {}) => {
    await readiness();
    const candidates = await bookingModel.find({
      status: 'confirmed', capacityReservationState: 'held', helper: null,
      assignmentState: { $in: ['pending', 'offered'] },
      $or: [
        { assignmentNextActionAt: { $lte: at } },
        { assignmentNextActionAt: null },
        { assignmentNextActionAt: { $exists: false } },
      ],
    }).select('_id').sort({ assignmentNextActionAt: 1, createdAt: 1 }).limit(limit).lean();
    let advanced = 0;
    for (const { _id } of candidates) {
      try {
        const result = await advanceBooking({ bookingId: _id, at, requestId: `assignment-worker:${_id}` });
        if (result.advanced) advanced += 1;
      } catch (error) {
        if (!['REKHA_ASSIGNMENT_CONFLICT', 11000].includes(error.code)) {
          loggerImpl.error('Rekha sequential Helper offer processing failed', { bookingId: _id, code: error.code, errorName: error.name });
        }
      }
    }
    return advanced;
  };

  return { acceptOffer, advanceBooking, declineOffer, listActiveOffers, processDueOffers };
};

export const rekhaAssignmentOfferService = createRekhaAssignmentOfferService();

export const processDueRekhaAssignmentOffers = (...args) => rekhaAssignmentOfferService.processDueOffers(...args);

export const startRekhaAssignmentOfferWorker = ({ intervalMs = Number(process.env.REKHA_ASSIGNMENT_WORKER_INTERVAL_MS) || 1000 } = {}) =>
  startResilientWorkerLoop({
    name: 'Rekha assignment offer worker',
    task: () => processDueRekhaAssignmentOffers(),
    intervalMs,
  });
