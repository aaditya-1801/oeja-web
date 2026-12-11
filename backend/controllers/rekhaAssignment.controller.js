import mongoose from 'mongoose';
import RekhaBooking from '../models/RekhaBooking.js';
import logger from '../utils/logger.js';
import {
  advanceBlueprintVisitStatus,
  cancelAcceptedJobByWorker,
  transitionVisit,
  updateWorkerTripLocation,
  verifyCodeAndCheckIn,
} from '../services/rekhaVisit.service.js';
import { rekhaAssignmentOfferService } from '../services/rekhaAssignmentOffer.service.js';
import { assertMeetingCodeConfigured } from '../services/rekhaMeetingCode.service.js';
import { activateTripCover, deactivateTripCover } from '../services/rekhaInsurance.service.js';
import { calculateFinalTripBill, getCurrentPricingConfig } from '../services/rekhaPricing.service.js';
import { broadcastToRekhaHelpers, emitRekhaEvent, notifyRekhaMilestone } from '../services/rekhaNotification.service.js';
import { postSystemChatMessage } from '../services/rekhaChat.service.js';
import { recordVisitStepDirect } from '../services/visitStep.service.js';

const bookingProjection = 'hospital hospitalName department date slotStart slotOffsetMinutes durationCode durationMinutes expectedHours serviceType bookingMode pickupAddress dropAddress preferredTravelMode patientSnapshot status helper visitStatus workerAcceptedAt travelLog tripTimer insurance finalBill hasActiveEmergency shiftCount chatSession chatAuditConsent notes priceSnapshot broadcastMode';

const publicAssignment = (booking) => ({
  _id: booking._id,
  hospital: booking.hospital,
  hospitalName: booking.hospitalName || booking.hospital?.name || 'Hospital Visit',
  department: booking.department,
  date: booking.date,
  slotStart: booking.slotStart,
  durationCode: booking.durationCode,
  durationMinutes: booking.durationMinutes,
  expectedHours: booking.expectedHours,
  serviceType: booking.serviceType || 'hospital_visit',
  bookingMode: booking.bookingMode || 'scheduled',
  pickupAddress: booking.pickupAddress || null,
  dropAddress: booking.dropAddress || null,
  preferredTravelMode: booking.preferredTravelMode || '',
  patientSnapshot: booking.patientSnapshot || null,
  notes: booking.notes || '',
  priceSnapshot: booking.priceSnapshot || null,
  status: booking.status,
  visitStatus: booking.visitStatus || (booking.helper ? 'assigned' : 'unassigned'),
  workerAcceptedAt: booking.workerAcceptedAt || null,
  travelLog: booking.travelLog || null,
  tripTimer: booking.tripTimer || null,
  insurance: booking.insurance || null,
  finalBill: booking.finalBill || null,
  hasActiveEmergency: Boolean(booking.hasActiveEmergency),
  shiftCount: booking.shiftCount || 1,
  chatSession: booking.chatSession || { status: 'open' },
  chatAuditConsent: booking.chatAuditConsent || { consented: true },
  broadcastMode: booking.broadcastMode !== false,
});

const failureResponse = (res, error) => {
  if (error.code === 'REKHA_ASSIGNMENT_CONFLICT') return res.status(409).json({ message: error.message });
  if (error.code === 'REKHA_VISIT_CONFLICT') return res.status(409).json({ message: error.message });
  if (error.code === 'INVALID_VISIT_TRANSITION' || error.code === 'INVALID_TRAVEL_MODE' || error.code === 'INVALID_GPS') return res.status(400).json({ message: error.message });
  if (error.code === 'MEETING_CODE_LOCKED') return res.status(429).json({ message: error.message });
  if (error.code === 'MEETING_CODE_NOT_CONFIGURED') return res.status(503).json({ message: 'Meeting-code service is not configured.' });
  if (error.code === 'VISIT_TRANSACTIONS_UNAVAILABLE') return res.status(503).json({ message: 'Visit updates require MongoDB transaction support.' });
  return res.status(500).json({ message: 'Unable to update this Rekha visit.' });
};

/**
 * First-to-Accept Broadcast Feed:
 * Returns ALL confirmed unassigned bookings so any approved online helper can accept first,
 * merged with any legacy sequential offers.
 */
export const listAvailableRekhaAssignments = async (req, res) => {
  try {
    const mapped = new Map();

    // First include targeted assignment offers (preserves exact Phase 3 offer contract)
    try {
      assertMeetingCodeConfigured();
      const offers = await rekhaAssignmentOfferService.listActiveOffers({ helperId: req.helper._id });
      for (const offer of offers) {
        if (offer?._id) mapped.set(String(offer._id), offer);
      }
    } catch (offerError) {
      if (offerError.code !== 'MEETING_CODE_NOT_CONFIGURED') throw offerError;
    }

    // Merge V2 Simple Chat-First open broadcast pool (first-to-accept) when MongoDB is connected
    if (mongoose.connection.readyState === 1) {
      const openBookings = await RekhaBooking.find({
        status: 'confirmed',
        helper: null,
        broadcastMode: true,
        activeAssignmentOffer: null,
        assignmentState: { $ne: 'offered' },
        visitStatus: { $in: ['unassigned', null] },
      })
        .select(bookingProjection)
        .populate('hospital', 'name address timeZone gates')
        .sort({ createdAt: -1 })
        .limit(50)
        .lean();

      for (const booking of openBookings) {
        if (!mapped.has(String(booking._id))) {
          const card = publicAssignment(booking);
          delete card.notes;
          mapped.set(String(booking._id), {
            ...card,
            openPool: true,
          });
        }
      }
    }

    return res.json({ assignments: Array.from(mapped.values()) });
  } catch (error) {
    logger.error('Unable to load Rekha assignments', { error });
    if (error.code === 'MEETING_CODE_NOT_CONFIGURED') return res.status(503).json({ message: 'Meeting-code service is not configured.' });
    return res.status(500).json({ message: 'Unable to load available assignments.' });
  }
};

export const listMyRekhaAssignments = async (req, res) => {
  try {
    const bookings = await RekhaBooking.find({ helper: req.helper._id, status: 'confirmed' })
      .select(bookingProjection)
      .populate('hospital', 'name address timeZone gates')
      .sort({ createdAt: -1 })
      .lean();
    return res.json({ assignments: bookings.map(publicAssignment) });
  } catch (error) {
    logger.error('Unable to load Helper Rekha assignments', { error });
    return res.status(500).json({ message: 'Unable to load your assignments.' });
  }
};

const startInstant = (booking) => {
  if (!Number.isInteger(booking?.slotOffsetMinutes) || !booking?.date || !booking?.slotStart) return null;
  const [year, month, day] = booking.date.split('-').map(Number);
  const [hour, minute] = booking.slotStart.split(':').map(Number);
  return new Date(Date.UTC(year, month - 1, day, hour, minute) - booking.slotOffsetMinutes * 60_000);
};

/**
 * Accepts a Rekha assignment:
 * - For targeted sequential offers / non-broadcast bookings: delegates to rekhaAssignmentOfferService.acceptOffer
 *   (enforces targeted helper, generates meeting code, updates RekhaAssignmentOffer atomically in transaction).
 * - For V2 Simple Chat-First broadcast bookings (broadcastMode === true, no active targeted offer):
 *   atomically claims first-come-first-served and opens the live auditable chat.
 */
export const acceptRekhaAssignment = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.bookingId)) {
      return res.status(404).json({ message: 'Assignment is no longer available.' });
    }

    const target = await RekhaBooking.findById(req.params.bookingId)
      .select(`${bookingProjection} assignmentState activeAssignmentOffer`)
      .populate('hospital', 'name address timeZone gates')
      .lean();
    if (!target) return res.status(409).json({ message: 'Assignment is no longer available.' });

    // Targeted offer / legacy package flow
    if (!target.broadcastMode || target.activeAssignmentOffer || target.assignmentState === 'offered') {
      const startsAt = startInstant(target);
      if (!startsAt || startsAt <= new Date()) {
        return res.status(409).json({ message: 'This visit has already started or its time could not be verified.' });
      }
      await rekhaAssignmentOfferService.acceptOffer({
        bookingId: target._id,
        helperId: req.helper._id,
        actorUserId: req.user._id,
        requestId: req.get?.('x-request-id'),
      });
      const assigned = await RekhaBooking.findOne({ _id: target._id, helper: req.helper._id })
        .select(bookingProjection)
        .populate('hospital', 'name address timeZone gates')
        .lean();
      if (!assigned) return res.status(409).json({ message: 'Assignment is no longer available.' });
      return res.json({ assignment: publicAssignment(assigned), accepted: true });
    }

    // V2 Simple Chat-First Broadcast Flow (First-to-Accept)
    const now = new Date();
    const helperName = `${req.user.firstName || ''} ${req.user.lastName || ''}`.trim() || 'Rekha Helper';

    const claimed = await RekhaBooking.findOneAndUpdate(
      {
        _id: req.params.bookingId,
        status: 'confirmed',
        broadcastMode: true,
        helper: null,
        visitStatus: { $in: ['unassigned', null] },
      },
      {
        $set: {
          helper: req.helper._id,
          visitStatus: 'assigned',
          assignmentState: 'assigned',
          assignedAt: now,
          workerAcceptedAt: now,
          'chatSession.status': 'open',
          'chatSession.openedAt': now,
        },
      },
      { new: true },
    )
      .select(bookingProjection)
      .populate('hospital', 'name address timeZone gates')
      .lean();

    if (!claimed) {
      const existing = await RekhaBooking.findOne({
        _id: req.params.bookingId,
        helper: req.helper._id,
        status: 'confirmed',
      })
        .select(bookingProjection)
        .populate('hospital', 'name address timeZone gates')
        .lean();
      if (existing) {
        return res.json({ assignment: publicAssignment(existing), accepted: true, alreadyAssigned: true });
      }
      return res.status(409).json({ message: 'Another Rekha Helper already accepted this job.' });
    }

    await recordVisitStepDirect({
      bookingId: claimed._id,
      step: 'assigned',
      actorUserId: req.user._id,
      actorRole: 'Helper',
      note: `${helperName} accepted the booking (first-to-accept).`,
    }).catch(() => {});

    await postSystemChatMessage({
      booking: { ...claimed, helper: { user: req.user._id } },
      actorUserId: req.user._id,
      text: `${helperName} accepted your Rekha booking! Share your exact pickup address, map pin, and any slips or documents right here in chat.`,
    }).catch(() => {});

    emitRekhaEvent({
      bookingId: String(claimed._id),
      userIds: [claimed.bookedBy, req.user._id],
      event: 'rekha:job_accepted',
      payload: {
        bookingId: String(claimed._id),
        helperName,
        visitStatus: 'assigned',
      },
      notifyOps: true,
    });

    broadcastToRekhaHelpers('rekha:job_claimed', { bookingId: String(claimed._id) });

    return res.json({ assignment: publicAssignment(claimed), accepted: true });
  } catch (error) {
    logger.error('Unable to accept Rekha assignment', { bookingId: req.params.bookingId, error });
    return failureResponse(res, error);
  }
};

/**
 * Simple 2-Button Flow — Button 1: Start Job
 * Starts the hourly billing clock + turns Trip Insurance COVER ON.
 */
export const startRekhaJob = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.bookingId)) {
      return res.status(404).json({ message: 'Booking not found.' });
    }
    const booking = await RekhaBooking.findOne({
      _id: req.params.bookingId,
      helper: req.helper._id,
      status: 'confirmed',
    });
    if (!booking) return res.status(404).json({ message: 'Assigned booking not found.' });

    if (booking.tripTimer?.startedAt && ['met_patient', 'in_progress', 'at_hospital'].includes(booking.visitStatus)) {
      return res.json({ booking: publicAssignment(booking), alreadyStarted: true });
    }
    if (['service_ended', 'completed', 'closed'].includes(booking.visitStatus)) {
      return res.status(409).json({ message: 'This job has already ended.' });
    }

    const now = new Date();
    booking.visitStatus = 'met_patient';
    booking.checkedInAt = booking.checkedInAt || now;
    booking.visitStartedAt = now;
    booking.tripTimer = {
      ...(booking.tripTimer?.toObject ? booking.tripTimer.toObject() : (booking.tripTimer || {})),
      startedAt: now,
      endedAt: null,
      ...(Number.isFinite(Number(req.body?.lat)) && Number.isFinite(Number(req.body?.lng))
        ? { lastKnownGps: { lat: Number(req.body.lat), lng: Number(req.body.lng), updatedAt: now } }
        : {}),
    };

    const cover = await activateTripCover({ booking, helperId: req.helper._id, now }).catch(() => null);
    if (cover) booking.insurance = cover;

    await booking.save();

    await recordVisitStepDirect({
      bookingId: booking._id,
      step: 'met_patient',
      actorUserId: req.user._id,
      actorRole: 'Helper',
      note: 'Helper started the job — hourly timer & trip cover started.',
    }).catch(() => {});

    await postSystemChatMessage({
      booking: { ...booking.toObject(), helper: { user: req.user._id } },
      actorUserId: req.user._id,
      text: `Job started at ${now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}. Hourly billing timer & Trip Protection Cover are now ON.`,
    }).catch(() => {});

    await notifyRekhaMilestone({ booking, step: 'met_patient' }).catch(() => {});

    return res.json({ booking: publicAssignment(booking), started: true });
  } catch (error) {
    logger.error('startRekhaJob failed', { bookingId: req.params.bookingId, error });
    return failureResponse(res, error);
  }
};

/**
 * Simple 2-Button Flow — Button 2: End Job
 * Stops the hourly billing clock + turns Trip Insurance COVER OFF + computes itemized extra balance.
 */
export const endRekhaJob = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.bookingId)) {
      return res.status(404).json({ message: 'Booking not found.' });
    }
    const booking = await RekhaBooking.findOne({
      _id: req.params.bookingId,
      helper: req.helper._id,
      status: 'confirmed',
    });
    if (!booking) return res.status(404).json({ message: 'Assigned booking not found.' });

    if (['service_ended', 'completed', 'closed'].includes(booking.visitStatus)) {
      return res.json({ booking: publicAssignment(booking), alreadyEnded: true });
    }

    const now = new Date();
    const startedAt = booking.tripTimer?.startedAt || booking.visitStartedAt || booking.workerAcceptedAt || now;
    const elapsedMinutes = Math.max(1, Math.ceil((now.getTime() - new Date(startedAt).getTime()) / 60_000));

    booking.visitStatus = 'service_ended';
    booking.completedAt = now;
    booking.tripTimer = {
      ...(booking.tripTimer?.toObject ? booking.tripTimer.toObject() : (booking.tripTimer || {})),
      startedAt,
      endedAt: now,
      elapsedMinutes,
    };

    const coverOff = await deactivateTripCover({ booking, now }).catch(() => null);
    if (coverOff) booking.insurance = coverOff;

    const currentConfig = await getCurrentPricingConfig().catch(() => null);
    const bookedHours = booking.expectedHours || Math.max(1, (booking.durationMinutes || 60) / 60);
    const upfrontPaidPaise = booking.priceSnapshot?.totalAmountPaise || 0;
    const bill = calculateFinalTripBill({
      bookedHours,
      startedAt,
      endedAt: now,
      offsetMinutes: booking.slotOffsetMinutes ?? 330,
      addons: booking.addons || [],
      upfrontPaidPaise,
      includeTripProtectionFee: Boolean(booking.priceSnapshot?.tripProtectionFeePaise),
      config: currentConfig,
    });

    booking.finalBill = {
      computedAt: now,
      ...bill,
    };

    await booking.save();

    await recordVisitStepDirect({
      bookingId: booking._id,
      step: 'service_ended',
      actorUserId: req.user._id,
      actorRole: 'Helper',
      note: `Job ended after ${elapsedMinutes} min. Total ₹${(bill.totalAmountPaise / 100).toFixed(2)}, Balance due ₹${(bill.balanceDuePaise / 100).toFixed(2)}.`,
    }).catch(() => {});

    const balanceMsg = bill.balanceDuePaise > 0
      ? `Extra balance due: ₹${(bill.balanceDuePaise / 100).toFixed(2)} (Booker can pay directly in this chat).`
      : 'No extra balance due — fully covered by upfront booking deposit.';

    await postSystemChatMessage({
      booking: { ...booking.toObject(), helper: { user: req.user._id } },
      actorUserId: req.user._id,
      text: `Job ended! Duration: ${elapsedMinutes} min · Final bill: ₹${(bill.totalAmountPaise / 100).toFixed(2)} · Upfront paid: ₹${(bill.upfrontPaidPaise / 100).toFixed(2)}. ${balanceMsg} Both Helper and Booker can now confirm & close this chat.`,
    }).catch(() => {});

    await notifyRekhaMilestone({ booking, step: 'service_ended', extra: { finalBill: booking.finalBill } }).catch(() => {});

    return res.json({ booking: publicAssignment(booking), finalBill: booking.finalBill, ended: true });
  } catch (error) {
    logger.error('endRekhaJob failed', { bookingId: req.params.bookingId, error });
    return failureResponse(res, error);
  }
};

export const declineRekhaAssignment = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.bookingId)) return res.status(404).json({ message: 'Offer not found.' });
    const result = await rekhaAssignmentOfferService.declineOffer({
      bookingId: req.params.bookingId, helperId: req.helper._id,
      actorUserId: req.user._id, requestId: req.get?.('x-request-id'),
    });
    return res.json(result);
  } catch (error) {
    logger.error('Unable to decline Rekha assignment offer', { bookingId: req.params.bookingId, error });
    return failureResponse(res, error);
  }
};

export const cancelAcceptedRekhaAssignment = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.bookingId)) return res.status(404).json({ message: 'Booking not found.' });
    const result = await cancelAcceptedJobByWorker({
      bookingId: req.params.bookingId,
      helperId: req.helper._id,
      actorUserId: req.user._id,
      reason: req.body?.reason || '',
    });
    return res.json(result);
  } catch (error) {
    logger.error('Unable to cancel accepted Rekha assignment', { bookingId: req.params.bookingId, error });
    return failureResponse(res, error);
  }
};

export const verifyRekhaMeetingCode = async (req, res) => {
  const code = req.body?.code;
  if (typeof code !== 'string' || !/^\d{4}$/.test(code)) return res.status(400).json({ message: 'Enter the four-digit code shared by the Patient.' });
  try {
    const result = await verifyCodeAndCheckIn({ bookingId: req.params.bookingId, helperId: req.helper._id, actorUserId: req.user._id, code, requestId: req.get?.('x-request-id') });
    if (!result.verified) return res.status(result.locked ? 429 : 400).json({ message: result.locked ? 'Meeting-code attempts are locked. Contact operations.' : 'The meeting code is incorrect.', attemptsRemaining: result.attemptsRemaining });
    return res.json({ visitStatus: result.visitStatus, checkedInAt: result.checkedInAt });
  } catch (error) {
    if (error.code === 'INVALID_VISIT_TRANSITION') return res.status(400).json({ message: error.message });
    return failureResponse(res, error);
  }
};

export const transitionRekhaVisit = async (req, res) => {
  const targetStatus = req.body?.status;
  const blueprintStatuses = ['on_the_way', 'met_patient', 'at_hospital', 'in_queue', 'test_done', 'leaving', 'service_ended'];
  if (blueprintStatuses.includes(targetStatus)) {
    try {
      const updated = await advanceBlueprintVisitStatus({
        bookingId: req.params.bookingId,
        helperId: req.helper._id,
        actorUserId: req.user._id,
        targetStatus,
        gps: req.body?.gps || null,
        travelMode: req.body?.travelMode || '',
        vehicleNumber: req.body?.vehicleNumber || '',
        note: req.body?.note || '',
        requestId: req.get?.('x-request-id'),
      });
      return res.json({ visitStatus: updated.visitStatus, booking: publicAssignment(updated) });
    } catch (error) {
      return failureResponse(res, error);
    }
  }
  if (!['in_progress', 'completed'].includes(targetStatus)) return res.status(400).json({ message: 'Visit status transition is invalid.' });
  try {
    const result = await transitionVisit({ bookingId: req.params.bookingId, helperId: req.helper._id, actorUserId: req.user._id, targetStatus, requestId: req.get?.('x-request-id') });
    return res.json(result);
  } catch (error) { return failureResponse(res, error); }
};

export const pushRekhaTripLocation = async (req, res) => {
  try {
    const result = await updateWorkerTripLocation({
      bookingId: req.params.bookingId,
      helperId: req.helper._id,
      lat: Number(req.body?.lat),
      lng: Number(req.body?.lng),
    });
    return res.json(result);
  } catch (error) { return failureResponse(res, error); }
};
