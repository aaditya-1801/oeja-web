import RekhaBooking from '../models/RekhaBooking.js';
import RekhaAssignmentOffer from '../models/RekhaAssignmentOffer.js';
import RekhaOperationsAlert from '../models/RekhaOperationsAlert.js';
import logger from '../utils/logger.js';

export const listAdminRekhaBookings = async (req, res) => {
  try {
    const bookings = await RekhaBooking.find({ capacityReservationState: { $ne: 'reserving' } })
      .select('patient hospital manualHospital department date slotStart slotOffsetMinutes durationCode durationMinutes status visitStatus expiresAt capacityReservationState priceSnapshot helper createdAt assignmentState assignmentOfferCount assignmentNextActionAt')
      .populate({ path: 'patient', select: 'user', populate: { path: 'user', select: 'firstName lastName' } })
      .populate('hospital', 'name address timeZone')
      .populate({ path: 'helper', select: 'user verificationStatus', populate: { path: 'user', select: 'firstName lastName' } })
      .sort({ createdAt: -1 }).limit(200).lean();
    const bookingIds = bookings.map(({ _id }) => _id);
    const [offers, alerts] = await Promise.all([
      RekhaAssignmentOffer.find({ booking: { $in: bookingIds } })
        .select('booking helper sequence state offeredAt expiresAt respondedAt respondedByUser requestId')
        .populate({ path: 'helper', select: 'user', populate: { path: 'user', select: 'firstName lastName' } })
        .sort({ booking: 1, sequence: 1 }).lean(),
      RekhaOperationsAlert.find({ booking: { $in: bookingIds } }).sort({ occurredAt: -1 }).lean(),
    ]);
    const offersByBooking = new Map();
    for (const offer of offers) {
      const key = offer.booking.toString();
      if (!offersByBooking.has(key)) offersByBooking.set(key, []);
      offersByBooking.get(key).push(offer);
    }
    const alertByBooking = new Map(alerts.map((alert) => [alert.booking.toString(), alert]));
    return res.json({ bookings: bookings.map((booking) => ({
      ...booking,
      hospital: booking.manualHospital || booking.hospital,
      assignmentOffers: offersByBooking.get(booking._id.toString()) || [],
      assignmentAlert: alertByBooking.get(booking._id.toString()) || null,
    })) });
  } catch (error) {
    logger.error('Unable to load Admin Rekha bookings', { error });
    return res.status(500).json({ message: 'Unable to load Rekha bookings.' });
  }
};
