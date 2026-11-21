import Patient from '../models/Patient.js';
import { getAuthorizedPatientIds } from '../services/patientFamilyAccess.service.js';
import Hospital from '../models/Hospital.js';
import RekhaBooking from '../models/RekhaBooking.js';
import { getSlotAvailability, makeSlotKeys, reserveSlotKeys, releaseSlotKeys, REKHA_BOOKING_HOLD_MS } from '../services/rekhaSlot.service.js';
import { rekhaReservationLeaseMs } from '../services/rekhaBookingExpiry.service.js';
import { validateDate } from '../validations/rekhaBooking.validation.js';
import logger from '../utils/logger.js';
import mongoose from 'mongoose';
import crypto from 'node:crypto';
import { createBookingPriceSnapshot } from '../services/rekhaPricing.service.js';
import { getAuthorizedPatientMeetingCode } from '../services/rekhaVisit.service.js';
import { cancelRekhaBookingWithRefundDetermination } from '../services/rekhaRefund.service.js';

const errorMessage = (error) => process.env.NODE_ENV === 'production' ? 'Internal Server Error' : error.message;
const publicBooking = (booking) => {
  const result = booking?.toObject ? booking.toObject() : { ...booking };
  for (const key of ['idempotencyKey', 'requestFingerprint', 'reservationLeaseUntil', 'reservedSlotKeys', 'capacityReservationState', 'reservationFailureCode', 'meetingCode', 'meetingCodeHash', 'meetingCodeEncrypted', 'meetingCodeAttempts', 'meetingCodeLockedAt', 'meetingCodeVerifiedAt']) delete result[key];
  if (result.helper?.user) {
    result.helper = { name: `${result.helper.user.firstName || ''} ${result.helper.user.lastName || ''}`.trim(), assignmentStatus: 'assigned' };
  } else if (result.helper) {
    result.helper = { assignmentStatus: 'assigned' };
  }
  return result;
};
const localDate = (timeZone, now = new Date()) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
};
export const listBookablePatients = async (req, res) => {
  try {
    const ids = await getAuthorizedPatientIds({ userId: req.user._id, permission: 'canBook' });
    const patients = await Patient.find({ _id: { $in: ids } }).populate('user', 'firstName lastName').select('user').lean();
    res.json({ patients: patients.map((patient) => ({ _id: patient._id, name: `${patient.user?.firstName || ''} ${patient.user?.lastName || ''}`.trim() || 'Patient' })) });
  } catch (error) { logger.error('listBookablePatients failed', { userId: req.user?._id, error }); res.status(500).json({ message: errorMessage(error) }); }
};

export const getRekhaSlots = async (req, res) => {
  try {
    const { hospitalId, date, department, duration } = req.validatedQuery || req.query;
    if (!validateDate(date)) return res.status(400).json({ message: 'Invalid date.' });
    const hospital = await Hospital.findOne({ _id: hospitalId, rekhaEnabled: true });
    if (!hospital) return res.status(404).json({ message: 'Hospital not found.' });
    const durationOption = hospital.bookingConfig.visitDurations.find((item) => item.code === duration);
    if (!durationOption || !hospital.departments.some((item) => item.enabled && item.name === department)) return res.status(400).json({ message: 'Invalid department or visit duration.' });
    if (date < localDate(hospital.timeZone)) return res.status(400).json({ message: 'Date must be today or later.' });
    let slots = await getSlotAvailability({ hospital, date, department, durationMinutes: durationOption.minutes });
    if (date === localDate(hospital.timeZone)) slots = slots.filter((slot) => Date.parse(slot.startAt) > Date.now());
    res.json({ slots, duration: durationOption });
  } catch (error) {
    logger.error('getRekhaSlots failed', { hospitalId: req.query.hospitalId, error });
    res.status(500).json({ message: errorMessage(error) });
  }
};

export const createRekhaBooking = async (req, res) => {
  let booking;
  let reservationLockId;
  let reservationHospitalId;
  let requestFingerprint;
  try {
    const canBookPatientIds = await getAuthorizedPatientIds({ userId: req.user._id, permission: 'canBook' });
    const patient = await Patient.findOne({ _id: { $eq: req.body.patientId, $in: canBookPatientIds } }).select('_id');
    if (!patient) return res.status(404).json({ message: 'Patient record not found.' });
    const key = req.idempotencyKey;
    const fingerprint = crypto.createHash('sha256').update(JSON.stringify({
      patientId: req.body.patientId, hospitalId: req.body.hospitalId, department: req.body.department,
      date: req.body.date, slotStart: req.body.slotStart, offsetMinutes: req.body.offsetMinutes ?? null,
      duration: req.body.duration, notes: req.body.notes || '',
    })).digest('hex');
    requestFingerprint = fingerprint;
    const existing = await RekhaBooking.findOne({ bookedBy: req.user._id, idempotencyKey: key }).select('+idempotencyKey +requestFingerprint');
    if (existing) {
      if (existing.requestFingerprint !== fingerprint) return res.status(409).json({ message: 'Idempotency-Key was already used with a different booking request.' });
      if (existing.status !== 'pending_payment' || !['reserving', 'held'].includes(existing.capacityReservationState)) return res.status(409).json({ message: 'This idempotent booking request has already completed or expired.' });
      return res.status(existing.capacityReservationState === 'held' ? 200 : 202).json({ booking: publicBooking(existing), retryAfterMs: existing.capacityReservationState === 'reserving' ? 1000 : undefined });
    }

    // The hospital document is the serialization fence shared with Admin
    // configuration changes. The lock is written before booking creation and
    // released only after the booking reaches held or compensated state.
    reservationLockId = new mongoose.Types.ObjectId();
    reservationHospitalId = new mongoose.Types.ObjectId(req.body.hospitalId);
    let hospital = await Hospital.findOneAndUpdate(
      { _id: req.body.hospitalId, rekhaEnabled: true },
      { $inc: { bookingActivitySeq: 1 }, $push: { bookingReservations: { bookingId: reservationLockId, leaseUntil: new Date(Date.now() + rekhaReservationLeaseMs()) } } },
      { new: true },
    ).select('+bookingReservations +bookingActivitySeq');
    if (!hospital) return res.status(404).json({ message: 'Hospital not found.' });
    const releaseReservationLock = () => Hospital.updateOne({ _id: hospital._id }, { $pull: { bookingReservations: { bookingId: reservationLockId } } });
    if (!validateDate(req.body.date) || req.body.date < localDate(hospital.timeZone)) { await releaseReservationLock(); return res.status(400).json({ message: 'Invalid booking date.' }); }
    if (!hospital.departments.some((item) => item.enabled && item.name === req.body.department)) { await releaseReservationLock(); return res.status(400).json({ message: 'Department is not available.' }); }
    const duration = hospital.bookingConfig.visitDurations.find((item) => item.code === req.body.duration);
    if (!duration) { await releaseReservationLock(); return res.status(400).json({ message: 'Visit duration is not available.' }); }
    let priceSnapshot;
    try { priceSnapshot = await createBookingPriceSnapshot(duration.code); }
    catch (error) {
      await releaseReservationLock();
      if (error.code === 'REKHA_PRICE_UNAVAILABLE') return res.status(503).json({ message: 'Rekha pricing is not available. Please retry later.' });
      throw error;
    }
    const candidates = makeSlotKeys(hospital, req.body.date, duration.minutes, req.body.department).filter((slot) => slot.start === req.body.slotStart);
    const matchingSlots = Number.isInteger(req.body.offsetMinutes)
      ? candidates.filter((slot) => slot.offsetMinutes === req.body.offsetMinutes)
      : candidates;
    if (matchingSlots.length !== 1) { await releaseReservationLock(); return res.status(400).json({ message: matchingSlots.length > 1 ? 'Selected time occurs twice due to a daylight-saving transition; choose the displayed UTC offset.' : 'Selected time is outside hospital OPD hours.' }); }
    const selectedSlot = matchingSlots[0];
    if (req.body.date === localDate(hospital.timeZone) && Date.parse(selectedSlot.startAt) <= Date.now()) { await releaseReservationLock(); return res.status(400).json({ message: 'Selected time has already passed.' }); }
    const keys = selectedSlot.keys;
    const now = new Date();
    booking = new RekhaBooking({
      _id: reservationLockId,
      patient: patient._id, bookedBy: req.user._id, hospital: hospital._id,
      department: req.body.department, date: req.body.date, slotStart: req.body.slotStart,
      slotOffsetMinutes: selectedSlot.offsetMinutes,
      durationCode: duration.code, durationMinutes: duration.minutes, notes: req.body.notes || '',
      priceSnapshot,
      status: 'pending_payment', expiresAt: null,
      idempotencyKey: key, requestFingerprint: fingerprint,
      reservationLeaseUntil: new Date(now.getTime() + rekhaReservationLeaseMs()),
      reservedSlotKeys: keys, capacityReservationState: 'reserving',
    });
    await booking.save();
    await reserveSlotKeys({
      hospital, date: booking.date, keys, department: booking.department, bookingId: booking._id,
      beforeReserveKey: async () => {
        const leaseUntil = new Date(Date.now() + rekhaReservationLeaseMs());
        const [bookingLease, hospitalLease] = await Promise.all([
          RekhaBooking.updateOne({ _id: booking._id, capacityReservationState: 'reserving' }, { $set: { reservationLeaseUntil: leaseUntil } }, { maxTimeMS: 10_000 }),
          Hospital.updateOne({ _id: hospital._id, 'bookingReservations.bookingId': booking._id }, { $set: { 'bookingReservations.$.leaseUntil': leaseUntil } }, { maxTimeMS: 10_000 }),
        ]);
        if (bookingLease.modifiedCount !== 1 || hospitalLease.matchedCount !== 1) throw Object.assign(new Error('Booking reservation lease was lost.'), { code: 'RESERVATION_ABORTED' });
      },
    });
    const expiresAt = new Date(Date.now() + REKHA_BOOKING_HOLD_MS);
    booking = await RekhaBooking.findOneAndUpdate(
      { _id: booking._id, status: 'pending_payment', capacityReservationState: 'reserving' },
      { $set: { capacityReservationState: 'held', expiresAt, reservationLeaseUntil: null } }, { new: true },
    );
    if (!booking) throw new Error('Booking reservation was interrupted and is being recovered.');
    await Hospital.updateOne({ _id: hospital._id }, { $pull: { bookingReservations: { bookingId: reservationLockId } } });
    res.status(201).json({ booking: publicBooking(booking) });
  } catch (error) {
    if (booking) {
      try {
        const compensating = await RekhaBooking.findOneAndUpdate(
          { _id: booking._id, status: 'pending_payment', capacityReservationState: 'reserving' },
          { $set: { status: 'expired', capacityReservationState: 'compensating', expiresAt: null, reservationLeaseUntil: null, reservationFailureCode: error.code || 'RESERVATION_FAILED' } },
          { new: true },
        );
        if (compensating) {
          await releaseSlotKeys({ hospitalId: booking.hospital, date: booking.date, keys: booking.reservedSlotKeys, bookingId: booking._id });
          await RekhaBooking.updateOne({ _id: booking._id, capacityReservationState: 'compensating' }, { $set: { capacityReservationState: 'released', reservationLeaseUntil: null } });
          await Hospital.updateOne({ _id: booking.hospital }, { $pull: { bookingReservations: { bookingId: booking._id } } });
        }
      } catch (cleanupError) {
        logger.error('Failed to compensate Rekha booking capacity; recovery worker will retry', { bookingId: booking._id, cleanupError });
      }
    } else if (reservationLockId) {
      await Hospital.updateOne({ _id: reservationHospitalId }, { $pull: { bookingReservations: { bookingId: reservationLockId } } }).catch(() => {});
    }
    if (error.code === 'SLOT_FULL') return res.status(409).json({ message: 'That time is no longer available. Choose another slot.' });
    logger.error('createRekhaBooking failed', { userId: req.user?._id, error });
    if (error.code === 11000 && req.idempotencyKey) {
      const winner = await RekhaBooking.findOne({ bookedBy: req.user._id, idempotencyKey: req.idempotencyKey }).select('+requestFingerprint').catch(() => null);
      if (winner?.requestFingerprint === requestFingerprint) return res.status(202).json({ booking: publicBooking(winner) });
    }
    res.status(500).json({ message: errorMessage(error) });
  }
};

export const listMyRekhaBookings = async (req, res) => {
  try {
    const canTrackPatientIds = await getAuthorizedPatientIds({ userId: req.user._id, permission: 'canTrack' });
    const bookings = await RekhaBooking.find({ patient: { $in: canTrackPatientIds }, capacityReservationState: { $ne: 'reserving' } }).select('-meetingCode -paymentOrderReference -idempotencyKey -requestFingerprint -reservationLeaseUntil -reservedSlotKeys -capacityReservationState -reservationFailureCode').populate('hospital', 'name address location timeZone gates').populate({ path: 'helper', select: 'user', populate: { path: 'user', select: 'firstName lastName' } }).sort({ createdAt: -1 }).lean();
    res.json({ bookings });
  } catch (error) { logger.error('listMyRekhaBookings failed', { userId: req.user?._id, error }); res.status(500).json({ message: errorMessage(error) }); }
};

export const getMyRekhaBooking = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.bookingId)) return res.status(404).json({ message: 'Booking not found.' });
    const canTrackPatientIds = await getAuthorizedPatientIds({ userId: req.user._id, permission: 'canTrack' });
    const booking = await RekhaBooking.findOne({ _id: req.params.bookingId, patient: { $in: canTrackPatientIds }, capacityReservationState: { $ne: 'reserving' } }).select('-meetingCode -paymentOrderReference -idempotencyKey -requestFingerprint -reservationLeaseUntil -reservedSlotKeys -capacityReservationState -reservationFailureCode').populate('hospital', 'name address location timeZone gates').populate({ path: 'helper', select: 'user', populate: { path: 'user', select: 'firstName lastName' } }).lean();
    if (!booking) return res.status(404).json({ message: 'Booking not found.' });
    res.json({ booking: publicBooking(booking) });
  } catch (error) { logger.error('getMyRekhaBooking failed', { bookingId: req.params.bookingId, userId: req.user?._id, error }); res.status(500).json({ message: errorMessage(error) }); }
};

export const getMyRekhaMeetingCode = async (req, res) => {
  try {
    const canTrackPatientIds = await getAuthorizedPatientIds({ userId: req.user._id, permission: 'canTrack' });
    const result = await getAuthorizedPatientMeetingCode({ bookingId: req.params.bookingId, patientIds: canTrackPatientIds });
    if (!result) return res.status(404).json({ message: 'Meeting code is not available for this booking.' });
    return res.json(result);
  } catch (error) {
    logger.error('getMyRekhaMeetingCode failed', { bookingId: req.params.bookingId, userId: req.user?._id, error });
    return res.status(500).json({ message: 'Meeting code is temporarily unavailable.' });
  }
};

export const cancelMyRekhaBooking = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.bookingId)) return res.status(404).json({ message: 'Active booking not found.' });
    const authorizedPatientIdsForCancellation = await getAuthorizedPatientIds({ userId: req.user._id, permission: 'canBook' });
    const booking = await cancelRekhaBookingWithRefundDetermination({
      bookingId: req.params.bookingId,
      patientIds: authorizedPatientIdsForCancellation,
      requestId: req.get('x-request-id') || `booking-cancel:${req.params.bookingId}`,
    });
    if (!booking) return res.status(404).json({ message: 'Active booking not found.' });
    if (booking.reservationLeaseUntil && booking.reservationLeaseUntil > new Date()) {
      // A reservation command may still be completing. Keep the releasing state
      // and lease for the recovery worker to compensate after its bounded window.
      return res.status(202).json({ message: 'Cancellation accepted; reserved capacity is being released.', booking: publicBooking(booking) });
    }
    await releaseSlotKeys({ hospitalId: booking.hospital, date: booking.date, keys: booking.reservedSlotKeys, bookingId: booking._id });
    await RekhaBooking.updateOne({ _id: booking._id, status: 'cancelled', capacityReservationState: 'releasing' }, { $set: { capacityReservationState: 'released' } });
    await Hospital.updateOne({ _id: booking.hospital }, { $pull: { bookingReservations: { bookingId: booking._id } } });
    res.json({ booking: publicBooking(booking) });
  } catch (error) { logger.error('cancelMyRekhaBooking failed', { bookingId: req.params.bookingId, userId: req.user?._id, error }); res.status(500).json({ message: errorMessage(error) }); }
};
