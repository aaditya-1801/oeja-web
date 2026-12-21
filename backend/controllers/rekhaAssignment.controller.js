import { isRekhaDemoPaymentEnabled } from '../services/rekhaDemoConfig.js';
import mongoose from 'mongoose';
import Notification from '../models/Notification.js';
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
import { notifyRekhaMilestone } from '../services/rekhaNotification.service.js';
import { assertMeetingCodeConfigured } from '../services/rekhaMeetingCode.service.js';

const bookingProjection = 'hospital manualHospital department date slotStart slotOffsetMinutes durationCode durationMinutes expectedHours serviceType bookingMode pickupAddress dropAddress preferredTravelMode patientSnapshot status isDemoPayment helper visitStatus visitStartedAt completedAt dropConfirmedAt workerAcceptedAt travelLog tripTimer insurance finalBill hasActiveEmergency shiftCount';

const startInstant = (booking) => {
  if (!Number.isInteger(booking.slotOffsetMinutes)) return null;
  const [year, month, day] = booking.date.split('-').map(Number);
  const [hour, minute] = booking.slotStart.split(':').map(Number);
  return new Date(Date.UTC(year, month - 1, day, hour, minute) - booking.slotOffsetMinutes * 60_000);
};

const publicAssignment = (booking) => ({
  _id: booking._id,
  hospital: booking.manualHospital || booking.hospital,
  department: booking.department,
  date: booking.date,
  slotStart: booking.slotStart,
  durationCode: booking.durationCode,
  durationMinutes: booking.durationMinutes,
  expectedHours: booking.expectedHours,
  serviceType: booking.serviceType || 'hospital_visit',
  bookingMode: booking.bookingMode || 'scheduled',
  isDemoPayment: booking.isDemoPayment === true,
  pickupAddress: booking.pickupAddress || null,
  dropAddress: booking.dropAddress || null,
  preferredTravelMode: booking.preferredTravelMode || '',
  patientSnapshot: booking.patientSnapshot || null,
  status: booking.status,
  visitStatus: booking.tripTimer?.endedAt || booking.completedAt ? 'completed' : booking.visitStatus || (booking.helper ? 'assigned' : 'unassigned'),
  visitStartedAt: booking.visitStartedAt || null,
  workerAcceptedAt: booking.workerAcceptedAt || null,
  travelLog: booking.travelLog || null,
  tripTimer: booking.tripTimer || null,
  insurance: booking.insurance || null,
  finalBill: booking.finalBill || null,
  hasActiveEmergency: Boolean(booking.hasActiveEmergency),
  shiftCount: booking.shiftCount || 1,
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

export const listAvailableRekhaAssignments = async (req, res) => {
  try {
    assertMeetingCodeConfigured();
    const offers = await rekhaAssignmentOfferService.listActiveOffers({ helperId: req.helper._id });
    return res.json({ assignments: offers });
  } catch (error) {
    logger.error('Unable to load Rekha assignments', { error });
    if (error.code === 'MEETING_CODE_NOT_CONFIGURED') return res.status(503).json({ message: 'Meeting-code service is not configured.' });
    return res.status(500).json({ message: 'Unable to load available assignments.' });
  }
};

export const listMyRekhaAssignments = async (req, res) => {
  try {
    const bookings = await RekhaBooking.find({ helper: req.helper._id, status: 'confirmed', ...(!isRekhaDemoPaymentEnabled() && { isDemoPayment: { $ne: true } }) })
      .select(bookingProjection).populate('hospital', 'name address timeZone gates').sort({ date: 1, slotStart: 1 }).lean();
    const unread = await Notification.aggregate([
      { $match: { recipient: req.user._id, type: 'RekhaChat', isRead: false, relatedId: { $in: bookings.map(({ _id }) => _id) } } },
      { $group: { _id: '$relatedId', count: { $sum: 1 } } },
    ]);
    const byBooking = new Map(unread.map(({ _id, count }) => [String(_id), count]));
    return res.json({ assignments: bookings.map((booking) => ({
      ...publicAssignment(booking), chatUnreadCount: byBooking.get(String(booking._id)) || 0,
    })) });
  } catch (error) {
    logger.error('Unable to load Helper Rekha assignments', { error });
    return res.status(500).json({ message: 'Unable to load your assignments.' });
  }
};

export const acceptRekhaAssignment = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.bookingId)) return res.status(404).json({ message: 'Assignment is no longer available.' });
    const booking = await RekhaBooking.findById(req.params.bookingId).select(bookingProjection).populate('hospital', 'name address timeZone gates').lean();
    if (!booking) return res.status(409).json({ message: 'Assignment is no longer available.' });
    const startsAt = startInstant(booking);
    if (!startsAt || (booking.bookingMode !== 'instant' && startsAt <= new Date())) return res.status(409).json({ message: 'This visit has already started or its time could not be verified.' });
    await rekhaAssignmentOfferService.acceptOffer({ offerId: req.body?.offerId, bookingId: booking._id, helperId: req.helper._id, actorUserId: req.user._id, requestId: req.get?.('x-request-id') });
    const assigned = await RekhaBooking.findOne({ _id: booking._id, helper: req.helper._id }).select(bookingProjection).populate('hospital', 'name address timeZone gates').lean();
    if (!assigned) return res.status(409).json({ message: 'Assignment is no longer available.' });
    return res.json({ assignment: publicAssignment(assigned), accepted: true });
  } catch (error) {
    logger.error('Unable to accept Rekha assignment', { bookingId: req.params.bookingId, error });
    return failureResponse(res, error);
  }
};

export const declineRekhaAssignment = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.bookingId)) return res.status(404).json({ message: 'Offer not found.' });
    const result = await rekhaAssignmentOfferService.declineOffer({
      offerId: req.body?.offerId, bookingId: req.params.bookingId, helperId: req.helper._id,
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
    const booking = await RekhaBooking.findById(req.params.bookingId).select('bookedBy patient helper serviceType patientSnapshot').lean().catch(() => null);
    if (booking) await notifyRekhaMilestone({ booking, step: 'checked_in', actorUserId: req.user._id });
    return res.json({ visitStatus: result.visitStatus, checkedInAt: result.checkedInAt });
  } catch (error) {
    if (error.code === 'INVALID_VISIT_TRANSITION') return res.status(400).json({ message: error.message });
    return failureResponse(res, error);
  }
};

export const transitionRekhaVisit = async (req, res) => {
  const targetStatus = req.body?.status;
  // Support both legacy 2-step transitions and full Blueprint 10-step live transitions!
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
        dropConfirmed: req.body?.dropConfirmed === true,
        dropLocation: req.body?.dropLocation || '',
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
    const booking = await RekhaBooking.findById(req.params.bookingId).select('+meetingCodeVerifiedAt').lean().catch(() => null);
    if (booking) {
      await notifyRekhaMilestone({ booking, step: targetStatus, actorUserId: req.user._id });
    }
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
