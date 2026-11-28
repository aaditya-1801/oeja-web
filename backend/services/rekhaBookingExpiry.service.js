import RekhaBooking from '../models/RekhaBooking.js';
import Hospital from '../models/Hospital.js';
import { releaseSlotKeys } from './rekhaSlot.service.js';
import logger from '../utils/logger.js';

const leaseMs = () => Math.max(120_000, Number(process.env.REKHA_RESERVATION_LEASE_MS) || 120_000);

const finishRelease = async (booking, { bookingModel, hospitalModel, release }) => {
  await release({ hospitalId: booking.hospital, date: booking.date, keys: booking.reservedSlotKeys, bookingId: booking._id });
  await bookingModel.updateOne({ _id: booking._id, capacityReservationState: { $in: ['releasing', 'compensating'] } }, { $set: { capacityReservationState: 'released', reservationLeaseUntil: null } });
  await hospitalModel.updateOne({ _id: booking.hospital }, { $pull: { bookingReservations: { bookingId: booking._id } } });
};

export const processRekhaBookingRecovery = async (now = new Date(), { bookingModel = RekhaBooking, hospitalModel = Hospital, release = releaseSlotKeys } = {}) => {
  let recovered = 0;
  const candidates = await bookingModel.find({
    $or: [
      { capacityReservationState: { $in: ['releasing', 'compensating'] }, $or: [{ reservationLeaseUntil: null }, { reservationLeaseUntil: { $lte: now } }] },
      { capacityReservationState: 'held', status: 'pending_payment', expiresAt: { $lte: now } },
      { capacityReservationState: 'reserving', reservationLeaseUntil: { $lte: now } },
      { capacityReservationState: { $in: ['held', 'reserving'] }, status: { $in: ['cancelled', 'expired'] } },
    ],
  }).select('+idempotencyKey +requestFingerprint').lean();

  for (const candidate of candidates) {
    let booking = candidate;
    if (candidate.capacityReservationState === 'held' && candidate.status === 'pending_payment') {
      booking = await bookingModel.findOneAndUpdate(
        { _id: candidate._id, status: 'pending_payment', capacityReservationState: 'held', expiresAt: { $lte: now } },
        { $set: { status: 'expired', capacityReservationState: 'releasing', reservationLeaseUntil: null } },
        { new: true },
      ).lean();
      if (!booking) continue;
    } else if (candidate.capacityReservationState === 'reserving') {
      booking = await bookingModel.findOneAndUpdate(
        { _id: candidate._id, status: 'pending_payment', capacityReservationState: 'reserving', reservationLeaseUntil: { $lte: now } },
        { $set: { status: 'expired', capacityReservationState: 'compensating', reservationLeaseUntil: null } },
        { new: true },
      ).lean();
      if (!booking) continue;
    } else if (candidate.capacityReservationState === 'held' && ['cancelled', 'expired'].includes(candidate.status)) {
      booking = await bookingModel.findOneAndUpdate(
        { _id: candidate._id, status: { $in: ['cancelled', 'expired'] }, capacityReservationState: 'held' },
        { $set: { capacityReservationState: 'releasing' } }, { new: true },
      ).lean();
      if (!booking) continue;
    } else if (candidate.capacityReservationState === 'reserving' && ['cancelled', 'expired'].includes(candidate.status)) {
      booking = await bookingModel.findOneAndUpdate(
        { _id: candidate._id, status: { $in: ['cancelled', 'expired'] }, capacityReservationState: 'reserving' },
        { $set: { capacityReservationState: 'compensating' } }, { new: true },
      ).lean();
      if (!booking) continue;
    }
    if (booking?.capacityReservationState === 'releasing' || booking?.capacityReservationState === 'compensating') {
      await finishRelease(booking, { bookingModel, hospitalModel, release });
      recovered += 1;
    }
  }

  // Heal a crash between acquiring a hospital configuration fence and creating
  // the booking document. The lease is refreshed while a booking is reserving.
  const staleHospitalLocks = await hospitalModel.find({ 'bookingReservations.leaseUntil': { $lte: now } }).select('+bookingReservations').lean();
  for (const hospital of staleHospitalLocks) {
    for (const lock of hospital.bookingReservations || []) {
      if (lock.leaseUntil > now) continue;
      const reservation = await bookingModel.findById(lock.bookingId).select('capacityReservationState').lean();
      if (!reservation || ['held', 'released'].includes(reservation.capacityReservationState)) {
        await hospitalModel.updateOne({ _id: hospital._id }, { $pull: { bookingReservations: { bookingId: lock.bookingId } } });
      }
    }
  }
  return recovered;
};

export const expirePendingRekhaBookings = processRekhaBookingRecovery;

export const startRekhaBookingExpiryWorker = ({ intervalMs = Number(process.env.REKHA_BOOKING_EXPIRY_INTERVAL_MS) || 30_000 } = {}) => {
  const run = () => processRekhaBookingRecovery().catch((error) => logger.error('Rekha booking recovery failed', { error }));
  void run();
  const timer = setInterval(run, intervalMs);
  timer.unref?.();
  return timer;
};

export const rekhaReservationLeaseMs = leaseMs;
