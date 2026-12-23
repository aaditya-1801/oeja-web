import { isRekhaDemoPaymentEnabled } from './rekhaDemoConfig.js';
import { emitRekhaEvent, notifyRekhaMilestone } from './rekhaNotification.service.js';
import { canServeRekhaService, usesWorkingHoursLimit } from './rekhaServiceAccess.js';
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
const NO_HELPER_RETRY_MS = 10 * 1000;
const requestIdOrUuid = (value) => typeof value === 'string' && /^[A-Za-z0-9._:-]{1,128}$/.test(value) ? value : crypto.randomUUID();
const assignmentConflict = (message) => Object.assign(new Error(message), { code: 'REKHA_ASSIGNMENT_CONFLICT' });
const bookingStartInstant = (booking) => {
  if (!Number.isInteger(booking.slotOffsetMinutes) || typeof booking.date !== 'string' || typeof booking.slotStart !== 'string') return null;
  const [year, month, day] = booking.date.split('-').map(Number);
  const [hour, minute] = booking.slotStart.split(':').map(Number);
  return new Date(Date.UTC(year, month - 1, day, hour, minute) - booking.slotOffsetMinutes * 60_000);
};

const assignmentDeadline = (booking) => {
  if (booking.bookingMode === 'instant') {
    const deadline = new Date(booking.instantAssignmentDeadline || booking.expiresAt || 0);
    return Number.isFinite(deadline.getTime()) ? deadline : null;
  }
  return bookingStartInstant(booking);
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

  const dutyFilter = (at) => ({
    verificationStatus: 'Approved', isOnline: true, activeShiftBooking: null,
    $or: [{ breakUntil: null }, { breakUntil: { $lte: at } }],
  });
  const sameId = (first, second) => String(first) === String(second);
  const recipients = (offer) => offer.eligibleHelpers?.length ? offer.eligibleHelpers : [offer.helper];
  const forHelper = (helperId) => ({
    $or: [{ eligibleHelpers: helperId }, { eligibleHelpers: { $exists: false }, helper: helperId }],
    declinedHelpers: { $ne: helperId },
  });
  const workingAt = (helper, booking) => {
    const hours = helper.workingHours;
    if (!usesWorkingHoursLimit(hours)) return true;
    const { start: shiftStart = '07:00', end: shiftEnd = '21:00', daysOfWeek = [0, 1, 2, 3, 4, 5, 6] } = hours;
    const day = new Date(booking.date + 'T00:00:00Z').getUTCDay();
    const minutes = (value) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
      ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5)) : NaN;
    const start = minutes(booking.slotStart);
    const end = start + booking.durationMinutes;
    const from = minutes(shiftStart);
    const to = minutes(shiftEnd);
    if (![start, from, to].every(Number.isFinite) || !Array.isArray(daysOfWeek) || from === to) return false;
    if (to > from) return daysOfWeek.includes(day) && start >= from && end <= to;
    return (daysOfWeek.includes(day) && start >= from && end <= to + 1440)
      || (daysOfWeek.includes((day + 6) % 7) && end <= to);
  };
  const activeVisits = (helperIds, session) => bookingModel.find({
    helper: { $in: helperIds }, status: 'confirmed',
    visitStatus: { $nin: ['service_ended', 'completed', 'closed'] },
    completedAt: null, 'tripTimer.endedAt': null,
  }).select('helper date slotStart slotOffsetMinutes durationMinutes visitStatus bookingMode workerAcceptedAt').session(session || null).lean();
  const freeFor = (helper, booking, visits, at) => {
    const scheduledStart = bookingStartInstant(booking)?.getTime();
    const start = booking.bookingMode === 'instant' ? Math.max(scheduledStart, at.getTime()) : scheduledStart;
    if ((booking.isDemoPayment && !isRekhaDemoPaymentEnabled()) || !Number.isFinite(start) || !Number.isFinite(booking.durationMinutes) || booking.durationMinutes <= 0
      || !(assignmentDeadline(booking) > at) || !workingAt(helper, booking)
      || !canServeRekhaService(helper, booking.serviceType)) return false;
    const end = start + booking.durationMinutes * 60000;
    return !visits.some((visit) => {
      if (!sameId(visit.helper, helper._id)) return false;
      if (visit.visitStatus !== 'assigned') return true;
      const otherStart = visit.bookingMode === 'instant' && visit.workerAcceptedAt ? new Date(visit.workerAcceptedAt).getTime() : bookingStartInstant(visit)?.getTime();
      return !Number.isFinite(otherStart) || (otherStart < end && otherStart + visit.durationMinutes * 60000 > start);
    });
  };
  const activeHelperIds = async (excludedIds, booking, session, at, filters = {}) => {
    const helpers = await helperModel.find({ ...filters, ...dutyFilter(at), _id: { $nin: excludedIds } })
      .select('_id user verificationStatus requestedServices approvedServices approvedServicesExplicit workingHours').sort({ createdAt: 1, _id: 1 }).session(session).lean();
    if (!helpers.length) return [];
    const activeUsers = await userModel.find({
      _id: { $in: helpers.map(({ user }) => user) }, role: 'Helper', status: 'Approved', isActive: { $ne: false },
    }).select('_id').session(session).lean();
    const activeIds = new Set(activeUsers.map(({ _id }) => String(_id)));
    const visits = await activeVisits(helpers.map(({ _id }) => _id), session);
    return helpers.filter((helper) => activeIds.has(String(helper.user)) && freeFor(helper, booking, visits, at));
  };

  // Only signal clients after the transaction commits. Clients re-read authorized offers.
  const notifyOffersChanged = async (helperIds) => {
    if (!helperIds?.length) return;
    try {
      const helpers = await Helper.find({ _id: { $in: helperIds } }).select('user').lean();
      emitRekhaEvent({ userIds: helpers.map(({ user }) => user), event: 'rekha:offers_changed', payload: {}, notifyOps: false });
    } catch (error) {
      loggerImpl.warn('Unable to signal Rekha offer update', { errorName: error.name });
    }
  };
  const queueForRetry = async (booking, session, at) => bookingModel.updateOne({
    _id: booking._id, status: 'confirmed', capacityReservationState: 'held', helper: null,
    assignmentState: 'pending', activeAssignmentOffer: null,
  }, { $set: { assignmentNextActionAt: new Date(Math.min(assignmentDeadline(booking)?.getTime() || Infinity, at.getTime() + NO_HELPER_RETRY_MS)) } }, { session });

  const exhaustBooking = async ({ booking, payment, session, requestId, at }) => {
    const changed = await bookingModel.updateOne({
      _id: booking._id, status: 'confirmed', capacityReservationState: 'held', helper: null,
      assignmentState: 'pending', assignmentOfferCount: booking.assignmentOfferCount,
      activeAssignmentOffer: null,
    }, { $set: {
      status: 'unfulfilled', assignmentState: 'unfulfilled', assignmentNextActionAt: null,
      capacityReservationState: 'releasing', reservationLeaseUntil: null,
      reservationFailureCode: 'HELPER_OFFERS_EXHAUSTED',
    } }, { session });
    if (changed.modifiedCount !== 1) throw assignmentConflict('Booking state changed while assignment offers were exhausted.');

    const existingAlert = await operationsAlertModel.exists({ booking: booking._id, type: 'ASSIGNMENT_OFFERS_EXHAUSTED' }).session(session);
    if (!existingAlert) {
      await operationsAlertModel.create([{
        booking: booking._id, type: 'ASSIGNMENT_OFFERS_EXHAUSTED', requestId,
        offerCount: booking.assignmentOfferCount, occurredAt: at,
      }], { session });
    }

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
    if (!booking || (booking.isDemoPayment && !isRekhaDemoPaymentEnabled()) || booking.status !== 'confirmed' || booking.capacityReservationState !== 'held'
      || booking.helper || booking.assignmentState !== 'pending' || booking.activeAssignmentOffer) return { offered: false };

    const payment = await capturedPaymentFor(booking._id, session);
    if (!payment) {
      await queueForRetry(booking, session, at);
      return { offered: false, waitingForCapturedPayment: true };
    }

    const previousOffers = await offerModel.find({ booking: booking._id }).select('helper eligibleHelpers declinedHelpers sequence state').session(session).lean();
    const start = assignmentDeadline(booking);
    if (previousOffers.length >= MAX_REKHA_ASSIGNMENT_OFFERS || !start || start <= at) {
      return exhaustBooking({ booking, payment, session, requestId, at });
    }
    // Keep a single durable active offer per booking. All eligible Helpers share its acceptance window.
    const excluded = previousOffers.flatMap((offer) => offer.state === 'accepted'
      ? [offer.helper, ...(offer.declinedHelpers || [])] : recipients(offer));
    const candidates = await activeHelperIds(excluded, booking, session, at);
    if (!candidates.length) {
      await queueForRetry(booking, session, at);
      return { offered: false, waitingForEligibleHelper: true };
    }
    const eligibleHelpers = candidates.map(({ _id }) => _id);
    const nextHelper = candidates[0];

    const sequence = previousOffers.length + 1;
    assertMeetingCodeConfigured();
    const offeredAt = at;
    const expiresAt = new Date(Math.min(start.getTime(), offeredAt.getTime() + REKHA_ASSIGNMENT_OFFER_TTL_MS));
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
      _id: offerId, booking: booking._id, helper: nextHelper._id, eligibleHelpers, excludedHelpers: excluded, sequence, state: 'offered',
      offeredAt, expiresAt, requestId,
    }], { session });
    return { offered: true, offerId, helperId: nextHelper._id, eligibleHelpers, sequence, expiresAt };
  };

  const advanceBooking = async ({ bookingId, requestId, at = now() }) => {
    const result = await transaction(async (session) => {
      let booking = await bookingModel.findById(bookingId).session(session).lean();
      if (!booking || (booking.isDemoPayment && !isRekhaDemoPaymentEnabled()) || booking.status !== 'confirmed' || booking.capacityReservationState !== 'held' || booking.helper) return { advanced: false };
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
      return { advanced: true, expiredOfferId: activeOffer._id, expiredHelpers: recipients(activeOffer), ...result };
    });
    await notifyOffersChanged([...(result.eligibleHelpers || []), ...(result.expiredHelpers || [])]);
    return result;
  };

  const assertHelperEligible = async (helperId, session, at) => {
    const helper = await helperModel.findOne({ _id: helperId, ...dutyFilter(at) }).session(session).lean();
    if (!helper) throw assignmentConflict('Go online and complete any mandatory break before responding.');
    const user = await userModel.findOne({ _id: helper.user, role: 'Helper', status: 'Approved', isActive: { $ne: false } }).select('_id').session(session).lean();
    if (!user) throw assignmentConflict('This Helper account is not active.');
    return helper;
  };

  const acceptOffer = async ({ bookingId, helperId, actorUserId, requestId, offerId }) => {
    const result = await transaction(async (session) => {
      const acceptedAt = now();
      const booking = await bookingModel.findOne({
        _id: bookingId, status: 'confirmed', capacityReservationState: 'held', helper: null,
        assignmentState: 'offered', assignmentNextActionAt: { $gt: acceptedAt },
      }).session(session).lean();
      if (!booking) {
        const alreadyAccepted = await bookingModel.exists({ _id: bookingId, helper: helperId, status: 'confirmed', assignmentState: 'assigned' }).session(session);
        if (alreadyAccepted) return { alreadyAssigned: true };
        throw assignmentConflict('This request is no longer available or has already been accepted.');
      }
      const helper = await assertHelperEligible(helperId, session, acceptedAt);
      const payment = await capturedPaymentFor(booking._id, session);
      if (!payment) throw assignmentConflict('The booking has no authoritative captured payment.');
      const startsAt = assignmentDeadline(booking);
      if (!startsAt || startsAt <= acceptedAt) throw assignmentConflict('This visit has already started or its time could not be verified.');
      const offer = await offerModel.findOne({
        _id: booking.activeAssignmentOffer, booking: booking._id, ...forHelper(helperId),
        state: 'offered', expiresAt: { $gt: acceptedAt },
      }).session(session).lean();
      if (!offer || (offerId && !sameId(offerId, offer._id))) throw assignmentConflict('This request is no longer available or has already been accepted.');

      const visits = await activeVisits([helperId], session);
      if (!freeFor(helper, booking, visits, acceptedAt)) {
        throw assignmentConflict('You are no longer available for this visit.');
      }
      // Serialize offer acceptance with worker permission and sign-in changes.
      await helperModel.updateOne({ _id: helperId }, { $inc: { __v: 1 } }, { session, timestamps: false });
      await assignBookingInSession({ bookingId, helperId, actorUserId, requestId, now: () => acceptedAt, session });
      const accepted = await offerModel.updateOne({
        _id: offer._id, booking: booking._id, state: 'offered', expiresAt: { $gt: acceptedAt },
      }, { $set: { helper: helperId, state: 'accepted', respondedAt: acceptedAt, respondedByUser: actorUserId } }, { session });
      if (accepted.modifiedCount !== 1) throw assignmentConflict('Another request changed this offer first.');
      const assigned = await bookingModel.updateOne({
        _id: booking._id, helper: helperId, status: 'confirmed', assignmentState: 'offered', activeAssignmentOffer: offer._id,
      }, { $set: { assignmentState: 'assigned', workerAcceptedAt: acceptedAt, activeAssignmentOffer: null, assignmentNextActionAt: null } }, { session });
      if (assigned.modifiedCount !== 1) throw assignmentConflict('Booking assignment state could not be finalized.');
      return { alreadyAssigned: false, offerId: offer._id, eligibleHelpers: recipients(offer), bookedBy: booking.bookedBy, patient: booking.patient, serviceType: booking.serviceType };
    });
    await notifyOffersChanged(result.eligibleHelpers);
    if (result.bookedBy) await notifyRekhaMilestone({
      booking: { _id: bookingId, bookedBy: result.bookedBy, patient: result.patient, serviceType: result.serviceType },
      step: 'assigned', actorUserId,
    });
    return result;
  };

  const declineOffer = async ({ bookingId, helperId, actorUserId, requestId, offerId }) => {
    const result = await transaction(async (session) => {
      const at = now();
      await assertHelperEligible(helperId, session, at);
      const booking = await bookingModel.findOne({
        _id: bookingId, status: 'confirmed', capacityReservationState: 'held', helper: null,
        assignmentState: 'offered', activeAssignmentOffer: { $ne: null }, assignmentNextActionAt: { $gt: at },
      }).session(session).lean();
      if (!booking) throw assignmentConflict('This request is no longer available or has already been accepted.');
      const offer = await offerModel.findOne({
        _id: booking.activeAssignmentOffer, booking: booking._id, ...forHelper(helperId),
        state: 'offered', expiresAt: { $gt: at },
      }).session(session).lean();
      if (!offer || (offerId && !sameId(offerId, offer._id))) throw assignmentConflict('This request is no longer available or has already been accepted.');
      const remaining = recipients(offer).filter((id) => !sameId(id, helperId) && !(offer.declinedHelpers || []).some((declined) => sameId(declined, id)));
      const changed = await offerModel.updateOne({ _id: offer._id, state: 'offered', declinedHelpers: { $ne: helperId }, expiresAt: { $gt: at } }, {
        $addToSet: { declinedHelpers: helperId },
        ...(remaining.length ? {} : { $set: { state: 'declined', respondedAt: at, respondedByUser: actorUserId } }),
      }, { session });
      if (changed.modifiedCount !== 1) throw assignmentConflict('Another request changed this offer first.');
      if (remaining.length) return { declined: true };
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
    await notifyOffersChanged([helperId, ...(result.eligibleHelpers || [])]);
    return { declined: true };
  };

  const listActiveOffers = async ({ helperId, at = now(), limit = 50 }) => {
    const helper = await helperModel.findOne({ _id: helperId, ...dutyFilter(at) })
      .select('_id verificationStatus requestedServices approvedServices approvedServicesExplicit workingHours').lean();
    if (!helper) return [];
    // An eligible Helper who comes online mid-window can join the same broadcast.
    const offers = await offerModel.find({
      $or: [{ eligibleHelpers: { $exists: true }, excludedHelpers: { $ne: helperId } },
        { eligibleHelpers: { $exists: false }, helper: helperId }],
      declinedHelpers: { $ne: helperId }, state: 'offered', expiresAt: { $gt: at },
    })
      .sort({ offeredAt: 1 }).limit(limit).populate({
        path: 'booking',
        select: 'hospital manualHospital.name manualHospital.address.city manualHospital.address.state department date slotStart slotOffsetMinutes durationCode durationMinutes status capacityReservationState assignmentState serviceType bookingMode isDemoPayment instantAssignmentDeadline expiresAt activeAssignmentOffer helper',
        populate: { path: 'hospital', select: 'name address timeZone gates' },
      }).lean();
    if (!offers.length) return [];
    const visits = await activeVisits([helperId]);
    const available = offers.filter((offer) => offer.booking?.status === 'confirmed'
      && offer.booking.capacityReservationState === 'held'
      && offer.booking.assignmentState === 'offered'
      && !offer.booking.helper && sameId(offer.booking.activeAssignmentOffer, offer._id)
      && freeFor(helper, offer.booking, visits, at));
    const visible = [];
    for (const offer of available) {
      if (offer.eligibleHelpers && !offer.eligibleHelpers.some((id) => sameId(id, helperId))) {
        const joined = await offerModel.updateOne({
          _id: offer._id, state: 'offered', expiresAt: { $gt: now() },
          eligibleHelpers: { $exists: true }, excludedHelpers: { $ne: helperId }, declinedHelpers: { $ne: helperId },
        }, { $addToSet: { eligibleHelpers: helperId } });
        if (!joined.matchedCount) continue;
      }
      visible.push(offer);
    }
    return visible.map((offer) => ({
      offerId: offer._id,
      sequence: offer.sequence,
      offeredAt: offer.offeredAt,
      expiresAt: offer.expiresAt,
      _id: offer.booking._id,
      hospital: offer.booking.manualHospital || offer.booking.hospital,
      department: offer.booking.department,
      date: offer.booking.date,
      slotStart: offer.booking.slotStart,
      slotOffsetMinutes: offer.booking.slotOffsetMinutes,
      durationCode: offer.booking.durationCode,
      durationMinutes: offer.booking.durationMinutes,
      serviceType: offer.booking.serviceType,
      bookingMode: offer.booking.bookingMode,
      isDemoPayment: offer.booking.isDemoPayment === true,
      status: offer.booking.status,
      visitStatus: offer.booking.visitStatus,
    }));
  };

  // Count the same online, service-eligible and conflict-free helpers used by the offer worker.
  const countAvailableHelpers = async ({ booking, filters = {}, at = now() }) => {
    if (booking.bookingMode === 'instant') {
      const local = new Date(at.getTime() + booking.slotOffsetMinutes * 60_000).toISOString();
      booking = { ...booking, date: local.slice(0, 10), slotStart: local.slice(11, 16),
        instantAssignmentDeadline: new Date(at.getTime() + REKHA_ASSIGNMENT_OFFER_TTL_MS) };
    }
    return (await activeHelperIds([], booking, null, at, filters)).length;
  };

  const wakeWaitingOffers = async ({ services, at = now() }) => {
    if (!services?.length) return;
    await bookingModel.updateMany({
      status: 'confirmed', capacityReservationState: 'held', helper: null,
      assignmentState: 'pending', activeAssignmentOffer: null,
      ...(services.includes('hospital_visit')
        ? { $or: [{ serviceType: { $in: services } }, { serviceType: { $exists: false } }] }
        : { serviceType: { $in: services } }),
      assignmentNextActionAt: { $gt: at },
    }, { $set: { assignmentNextActionAt: at } });
  };

  const processDueOffers = async ({ at = now(), limit = 100 } = {}) => {
    await readiness();
    const candidates = await bookingModel.find({
      status: 'confirmed', capacityReservationState: 'held', helper: null,
      assignmentState: { $in: ['pending', 'offered'] },
      ...(!isRekhaDemoPaymentEnabled() && { isDemoPayment: { $ne: true } }),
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
          loggerImpl.error('Rekha Helper offer processing failed', { bookingId: _id, code: error.code, errorName: error.name });
        }
      }
    }
    return advanced;
  };

  return { acceptOffer, advanceBooking, declineOffer, listActiveOffers, processDueOffers, wakeWaitingOffers, countAvailableHelpers };
};

export const rekhaAssignmentOfferService = createRekhaAssignmentOfferService();

export const processDueRekhaAssignmentOffers = (...args) => rekhaAssignmentOfferService.processDueOffers(...args);

export const startRekhaAssignmentOfferWorker = ({ intervalMs = Number(process.env.REKHA_ASSIGNMENT_WORKER_INTERVAL_MS) || 1000 } = {}) =>
  startResilientWorkerLoop({
    name: 'Rekha assignment offer worker',
    task: () => processDueRekhaAssignmentOffers(),
    intervalMs,
  });
