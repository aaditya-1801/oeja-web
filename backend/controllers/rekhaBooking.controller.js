import User from '../models/User.js';
import { canServeRekhaService } from '../services/rekhaServiceAccess.js';
import Notification from '../models/Notification.js';
import { rekhaChatMode } from '../services/rekhaChat.service.js';
import Patient from '../models/Patient.js';
import Helper from '../models/Helper.js';
import { getAuthorizedPatientIds } from '../services/patientFamilyAccess.service.js';
import Hospital from '../models/Hospital.js';
import RekhaBooking from '../models/RekhaBooking.js';
import { getSlotAvailability, makeSlotKeys, reserveSlotKeys, releaseSlotKeys, REKHA_BOOKING_HOLD_MS } from '../services/rekhaSlot.service.js';
import { rekhaReservationLeaseMs } from '../services/rekhaBookingExpiry.service.js';
import { validateDate } from '../validations/rekhaBooking.validation.js';
import logger from '../utils/logger.js';
import mongoose from 'mongoose';
import crypto from 'node:crypto';
import {
  createBookingPriceSnapshot,
  createHourlyBookingPriceSnapshot,
  getCurrentPricingConfig,
  getEffectiveHourlyConfig,
} from '../services/rekhaPricing.service.js';
import { getAuthorizedPatientMeetingCode } from '../services/rekhaVisit.service.js';
import { cancelRekhaBookingWithRefundDetermination } from '../services/rekhaRefund.service.js';
import { toPublicWorkerCard } from './helper.controller.js';

const errorMessage = (error) => process.env.NODE_ENV === 'production' ? 'Internal Server Error' : error.message;

const publicBooking = (booking, includeVault = false) => {
  const result = booking?.toObject ? booking.toObject() : { ...booking };
  if (!includeVault) delete result.abhaSync;
  if (!result.hospital && result.manualHospital) result.hospital = result.manualHospital;
  if ((result.tripTimer?.endedAt || result.completedAt) && !['service_ended', 'completed', 'closed'].includes(result.visitStatus)) result.visitStatus = 'completed';
  for (const key of [
    'idempotencyKey', 'requestFingerprint', 'reservationLeaseUntil', 'reservedSlotKeys',
    'capacityReservationState', 'reservationFailureCode', 'meetingCode', 'meetingCodeHash',
    'meetingCodeEncrypted', 'meetingCodeAttempts', 'meetingCodeLockedAt', 'meetingCodeVerifiedAt',
    'paymentOrderReference', 'balancePaymentOrderReference',
  ]) delete result[key];
  if (result.helper?.user) {
    result.helper = {
      ...toPublicWorkerCard(result.helper),
      assignmentStatus: 'assigned',
    };
  } else if (result.helper) {
    result.helper = { assignmentStatus: 'assigned' };
  }
  if (result.selectedHelper?.user) {
    result.selectedHelper = toPublicWorkerCard(result.selectedHelper);
  }
  return result;
};

const localDate = (timeZone, now = new Date()) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
};

const computeAge = (dob) => {
  if (!dob) return null;
  const parsed = new Date(dob);
  if (!Number.isFinite(parsed.getTime())) return null;
  const diff = Date.now() - parsed.getTime();
  return Math.max(0, Math.floor(diff / (365.25 * 24 * 60 * 60 * 1000)));
};

export const listBookablePatients = async (req, res) => {
  try {
    const ids = await getAuthorizedPatientIds({ userId: req.user._id, permission: 'canBook' });
    const patients = await Patient.find({ _id: { $in: ids } })
      .populate('user', 'firstName lastName phone')
      .select('user dateOfBirth mobilityNeeds languagePreference healthNotes emergencyContact smsUpdatesPhone abhaAddress')
      .lean();
    res.json({
      patients: patients.map((patient) => ({
        _id: patient._id,
        name: `${patient.user?.firstName || ''} ${patient.user?.lastName || ''}`.trim() || 'Patient',
        isSelf: String(patient.user?._id) === String(req.user._id),
        age: computeAge(patient.dateOfBirth),
        mobilityNeeds: patient.mobilityNeeds || '',
        languagePreference: patient.languagePreference || '',
        healthNotes: patient.healthNotes || '',
        emergencyContact: patient.emergencyContact || null,
        smsUpdatesPhone: patient.smsUpdatesPhone || patient.user?.phone || '',
        abhaAddress: patient.abhaAddress || '',
      })),
    });
  } catch (error) {
    logger.error('listBookablePatients failed', { userId: req.user?._id, error });
    res.status(500).json({ message: errorMessage(error) });
  }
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
    const patient = await Patient.findOne({ _id: { $eq: req.body.patientId, $in: canBookPatientIds } })
      .populate('user', 'phone')
      .lean();
    if (!patient) return res.status(404).json({ message: 'Patient record not found.' });

    const serviceType = req.body.serviceType || 'hospital_visit';
    const bookingMode = req.body.bookingMode || 'scheduled';
    const isHourly = req.body.duration === 'hourly'
      || (req.body.expectedHours != null && req.body.expectedHours !== '' && Number.isFinite(Number(req.body.expectedHours)));

    // Blueprint Slide 7 & 9: Report collection requires family's signed authorisation & ID in app
    if (serviceType === 'report_pickup') {
      const auth = req.body.reportAuthorization || {};
      if (!auth.signedAuthUrl && !auth.signedAuthNote) {
        return res.status(400).json({ message: 'Report pickup requires family signed authorisation and ID uploaded in the app.' });
      }
    }

    // Blueprint Slide 2 & 9: Verify Booker-chosen worker if specified
    let selectedHelper = null;
    if (req.body.selectedHelperId) {
      selectedHelper = await Helper.findOne({
        _id: req.body.selectedHelperId,
        verificationStatus: 'Approved',
      }).lean();
      if (!selectedHelper || !await User.exists({ _id: selectedHelper.user, role: 'Helper', status: 'Approved', isActive: { $ne: false } })) {
        return res.status(400).json({ message: 'Selected Rekha worker is not verified or unavailable.' });
      }
      if (selectedHelper.breakUntil && new Date(selectedHelper.breakUntil) > new Date()) {
        return res.status(409).json({ message: 'Selected Rekha worker is on a mandatory 5-hour rest break. Please choose another worker.' });
      }
      if (!canServeRekhaService(selectedHelper, serviceType)) {
        return res.status(400).json({ message: 'Selected Rekha worker is not approved for this service type.' });
      }
    }

    const key = req.idempotencyKey;
    const fingerprint = crypto.createHash('sha256').update(JSON.stringify({
      patientId: req.body.patientId,
      hospitalId: req.body.hospitalId || null,
      ...(req.body.manualHospital && { manualHospital: req.body.manualHospital }),
      department: serviceType === 'park_walk' ? 'Park walk' : serviceType === 'report_pickup' ? 'Report collection' : req.body.department || 'General OPD',
      date: req.body.date,
      slotStart: req.body.slotStart,
      offsetMinutes: req.body.offsetMinutes ?? null,
      duration: req.body.duration,
      expectedHours: req.body.expectedHours ?? null,
      serviceType,
      bookingMode,
      selectedHelperId: req.body.selectedHelperId || null,
      notes: req.body.notes || '',
    })).digest('hex');
    requestFingerprint = fingerprint;

    const existing = await RekhaBooking.findOne({ bookedBy: req.user._id, idempotencyKey: key }).select('+idempotencyKey +requestFingerprint');
    if (existing) {
      if (existing.requestFingerprint !== fingerprint) return res.status(409).json({ message: 'Idempotency-Key was already used with a different booking request.' });
      if (existing.status !== 'pending_payment' || !['reserving', 'held'].includes(existing.capacityReservationState)) return res.status(409).json({ message: 'This idempotent booking request has already completed or expired.' });
      return res.status(existing.capacityReservationState === 'held' ? 200 : 202).json({ booking: publicBooking(existing), retryAfterMs: existing.capacityReservationState === 'reserving' ? 1000 : undefined });
    }

    const patientSnapshot = {
      age: computeAge(patient.dateOfBirth),
      mobilityNeeds: patient.mobilityNeeds || '',
      languagePreference: patient.languagePreference || '',
      healthNotes: patient.healthNotes || '',
      emergencyContact: {
        name: patient.emergencyContact?.name || '',
        phone: patient.emergencyContact?.phone || '',
      },
      smsUpdatesPhone: patient.smsUpdatesPhone || patient.user?.phone || '',
    };

    // ── Blueprint Hourly Booking Flow (Supports hospital_visit, report_pickup, park_walk, addons) ──
    if (isHourly) {
      if (!validateDate(req.body.date)) return res.status(400).json({ message: 'Invalid booking date.' });
      let hospital = null;
      if (req.body.hospitalId) {
        hospital = await Hospital.findOne({ _id: req.body.hospitalId, rekhaEnabled: true }).lean();
        if (!hospital) return res.status(404).json({ message: 'Hospital not found.' });
      }
      const offsetMinutes = Number.isInteger(req.body.offsetMinutes) ? req.body.offsetMinutes : 330;
      const [year, month, day] = req.body.date.split('-').map(Number);
      const [hour, minute] = req.body.slotStart.split(':').map(Number);
      const startAt = new Date(Date.UTC(year, month - 1, day, hour, minute) - offsetMinutes * 60_000);
      const expectedHours = Number(req.body.expectedHours);

      const { snapshot: priceSnapshot, quote } = await createHourlyBookingPriceSnapshot({
        startAt,
        expectedHours,
        offsetMinutes,
        serviceType,
        addons: req.body.addons || [],
      });

      const currentConfig = await getCurrentPricingConfig().catch(() => null);
      const hc = getEffectiveHourlyConfig(currentConfig);
      const lockTimeAt = bookingMode === 'instant'
        ? new Date()
        : req.body.lockTimeAt
          ? new Date(req.body.lockTimeAt)
          : new Date(startAt.getTime() - hc.defaultLockLeadMinutes * 60_000);

      const expiresAt = new Date(Date.now() + REKHA_BOOKING_HOLD_MS);
      booking = await RekhaBooking.create({
        patient: patient._id,
        bookedBy: req.user._id,
        hospital: hospital?._id || null,
        manualHospital: req.body.manualHospital,
        department: serviceType === 'park_walk' ? 'Park walk' : serviceType === 'report_pickup' ? 'Report collection' : req.body.department || 'General OPD',
        date: req.body.date,
        slotStart: req.body.slotStart,
        slotOffsetMinutes: offsetMinutes,
        durationCode: 'hourly',
        durationMinutes: Math.round(expectedHours * 60),
        expectedHours,
        serviceType,
        bookingMode,
        lockTimeAt,
        pickupAddress: req.body.pickupAddress || {},
        dropAddress: req.body.dropAddress || {},
        preferredTravelMode: req.body.preferredTravelMode || '',
        patientSnapshot,
        selectedHelper: selectedHelper?._id || null,
        addons: quote.addons || [],
        reportAuthorization: serviceType === 'report_pickup' ? {
          signedAuthNote: req.body.reportAuthorization?.signedAuthNote || '',
          signedAuthUrl: req.body.reportAuthorization?.signedAuthUrl || '',
          idDocUrl: req.body.reportAuthorization?.idDocUrl || '',
          uploadedAt: new Date(),
        } : undefined,
        notes: req.body.notes || '',
        priceSnapshot,
        insurance: {
          coverStatus: 'inactive',
          tripProtectionFeePaise: priceSnapshot.tripProtectionFeePaise || 0,
        },
        status: 'pending_payment',
        expiresAt,
        idempotencyKey: key,
        requestFingerprint: fingerprint,
        capacityReservationState: 'held',
      });

      return res.status(201).json({ booking: publicBooking(booking), quote });
    }

    // ── Legacy Hospital Slot-Bound Package Booking Flow (Preserved for Phase 2/3 Compatibility) ──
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
      durationCode: duration.code, durationMinutes: duration.minutes,
      expectedHours: Math.max(1, Math.round(duration.minutes / 60)),
      serviceType, bookingMode,
      selectedHelper: selectedHelper?._id || null,
      pickupAddress: req.body.pickupAddress || {},
      dropAddress: req.body.dropAddress || {},
      patientSnapshot,
      notes: req.body.notes || '',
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
    if (booking && booking.capacityReservationState === 'reserving') {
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

// A booker can retain their own receipt even when the recipient does not
// grant live tracking access. This projection deliberately omits the helper,
// meeting code, private addresses, medical notes, chat and location data.
const bookerReceipt = (booking) => ({
  _id: booking._id,
  bookedBy: booking.bookedBy,
  patient: booking.patient,
  hospital: booking.hospital || booking.manualHospital,
  department: booking.department,
  date: booking.date,
  slotStart: booking.slotStart,
  slotOffsetMinutes: booking.slotOffsetMinutes,
  durationCode: booking.durationCode,
  durationMinutes: booking.durationMinutes,
  expectedHours: booking.expectedHours,
  serviceType: booking.serviceType,
  bookingMode: booking.bookingMode,
  status: booking.status,
  expiresAt: booking.expiresAt,
  priceSnapshot: booking.priceSnapshot,
  isDemoPayment: booking.isDemoPayment === true,
  createdAt: booking.createdAt,
  visitStatus: ['service_ended', 'completed', 'closed'].includes(booking.visitStatus) || booking.tripTimer?.endedAt || booking.completedAt ? 'completed' : undefined,
  limitedAccess: true,
});

export const listMyRekhaBookings = async (req, res) => {
  try {
    const canTrackPatientIds = await getAuthorizedPatientIds({ userId: req.user._id, permission: 'canTrack' });
    const bookings = await RekhaBooking.find({ $or: [{ patient: { $in: canTrackPatientIds } }, { bookedBy: req.user._id }], capacityReservationState: { $ne: 'reserving' } })
      .select('-meetingCode -paymentOrderReference -balancePaymentOrderReference -idempotencyKey -requestFingerprint -reservationLeaseUntil -reservedSlotKeys -capacityReservationState -reservationFailureCode +meetingCodeVerifiedAt')
      .populate('hospital', 'name address location timeZone gates')
      .populate({ path: 'helper', select: '-documents -privateAddress', populate: { path: 'user', select: 'firstName lastName gender' } })
      .populate({ path: 'selectedHelper', select: '-documents -privateAddress', populate: { path: 'user', select: 'firstName lastName gender' } })
      .sort({ createdAt: -1 }).lean();
    const tracked = new Set(canTrackPatientIds.map(String));
    const ownPatient = await Patient.findOne({ user: req.user._id }).select('_id').lean();
    const canChat = (item) => String(item.bookedBy) === String(req.user._id) || (ownPatient && String(item.patient) === String(ownPatient._id));
    const own = bookings.filter((item) => tracked.has(String(item.patient)) && canChat(item));
    const unread = await Notification.aggregate([
      { $match: { recipient: req.user._id, type: 'RekhaChat', isRead: false, relatedId: { $in: own.map(({ _id }) => _id) } } },
      { $group: { _id: '$relatedId', count: { $sum: 1 } } },
    ]);
    const byBooking = new Map(unread.map(({ _id, count }) => [String(_id), count]));
    res.json({ bookings: bookings.map((item) => !tracked.has(String(item.patient)) ? bookerReceipt(item) : ({
      ...publicBooking(item, !!ownPatient && String(item.patient) === String(ownPatient._id)),
      chatAccess: Boolean(canChat(item)),
      chatMode: canChat(item) ? rekhaChatMode(item) : 'waiting',
      chatUnreadCount: byBooking.get(String(item._id)) || 0,
    })) });
  } catch (error) { logger.error('listMyRekhaBookings failed', { userId: req.user?._id, error }); res.status(500).json({ message: errorMessage(error) }); }
};

export const getMyRekhaBooking = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.bookingId)) return res.status(404).json({ message: 'Booking not found.' });
    const canTrackPatientIds = await getAuthorizedPatientIds({ userId: req.user._id, permission: 'canTrack' });
    const booking = await RekhaBooking.findOne({ _id: req.params.bookingId, $or: [{ patient: { $in: canTrackPatientIds } }, { bookedBy: req.user._id }], capacityReservationState: { $ne: 'reserving' } })
      .select('-meetingCode -paymentOrderReference -balancePaymentOrderReference -idempotencyKey -requestFingerprint -reservationLeaseUntil -reservedSlotKeys -capacityReservationState -reservationFailureCode +meetingCodeVerifiedAt')
      .populate('hospital', 'name address location timeZone gates')
      .populate({ path: 'helper', select: '-documents -privateAddress', populate: { path: 'user', select: 'firstName lastName gender' } })
      .populate({ path: 'selectedHelper', select: '-documents -privateAddress', populate: { path: 'user', select: 'firstName lastName gender' } })
      .lean();
    if (!booking) return res.status(404).json({ message: 'Booking not found.' });
    if (!canTrackPatientIds.map(String).includes(String(booking.patient))) return res.json({ booking: bookerReceipt(booking) });
    const ownPatient = await Patient.findOne({ user: req.user._id }).select('_id').lean();
    const canChat = String(booking.bookedBy) === String(req.user._id) || (ownPatient && String(booking.patient) === String(ownPatient._id));
    res.json({ booking: {
      ...publicBooking(booking, !!ownPatient && String(booking.patient) === String(ownPatient._id)),
      chatAccess: Boolean(canChat),
      chatMode: canChat ? rekhaChatMode(booking) : 'waiting',
    } });
  } catch (error) { logger.error('getMyRekhaBooking failed', { bookingId: req.params.bookingId, userId: req.user?._id, error }); res.status(500).json({ message: errorMessage(error) }); }
};

export const getMyRekhaMeetingCode = async (req, res) => {
  try {
    const canTrackPatientIds = await getAuthorizedPatientIds({ userId: req.user._id, permission: 'canTrack' });
    const result = await getAuthorizedPatientMeetingCode({ bookingId: req.params.bookingId, patientIds: canTrackPatientIds });
    if (!result) return res.status(404).json({ message: 'Meeting code is not available for this booking.' });
    return res.set('Cache-Control', 'no-store').json(result);
  } catch (error) {
    logger.error('getMyRekhaMeetingCode failed', { bookingId: req.params.bookingId, userId: req.user?._id, error });
    return res.status(500).json({ message: 'Meeting code is temporarily unavailable.' });
  }
};

export const cancelMyRekhaBooking = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.bookingId)) return res.status(404).json({ message: 'Active booking not found.' });
    const authorizedPatientIdsForCancellation = await getAuthorizedPatientIds({ userId: req.user._id, permission: 'canBook' });
    const existing = await RekhaBooking.findOne({ _id: req.params.bookingId, patient: { $in: authorizedPatientIdsForCancellation } }).lean();
    if (!existing) return res.status(404).json({ message: 'Active booking not found.' });

    // Blueprint Slide 6 & 11: Instant booking has NO cancellation after booking/accepting
    if (existing.bookingMode === 'instant' && existing.status === 'confirmed') {
      return res.status(409).json({
        code: 'INSTANT_BOOKING_NO_CANCEL',
        message: 'Instant bookings cannot be cancelled after confirmation. Contact Ops for an emergency exception.',
      });
    }

    const booking = await cancelRekhaBookingWithRefundDetermination({
      bookingId: req.params.bookingId,
      patientIds: authorizedPatientIdsForCancellation,
      requestId: req.get('x-request-id') || `booking-cancel:${req.params.bookingId}`,
    });
    if (!booking) return res.status(404).json({ message: 'Active booking not found.' });
    if (booking.reservationLeaseUntil && booking.reservationLeaseUntil > new Date()) {
      return res.status(202).json({ message: 'Cancellation accepted; reserved capacity is being released.', booking: publicBooking(booking) });
    }
    if (booking.hospital && booking.reservedSlotKeys?.length) {
      await releaseSlotKeys({ hospitalId: booking.hospital, date: booking.date, keys: booking.reservedSlotKeys, bookingId: booking._id });
      await Hospital.updateOne({ _id: booking.hospital }, { $pull: { bookingReservations: { bookingId: booking._id } } });
    }
    await RekhaBooking.updateOne({ _id: booking._id, status: 'cancelled', capacityReservationState: 'releasing' }, { $set: { capacityReservationState: 'released' } });
    res.json({ booking: publicBooking(booking) });
  } catch (error) { logger.error('cancelMyRekhaBooking failed', { bookingId: req.params.bookingId, userId: req.user?._id, error }); res.status(500).json({ message: errorMessage(error) }); }
};
