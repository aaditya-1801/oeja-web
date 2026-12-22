import Review from '../models/Review.js';
import Appointment from '../models/Appointment.js';
import Patient from '../models/Patient.js';
import Doctor from '../models/Doctor.js';
import Payment from '../models/Payment.js';
import AskDocCheckout from '../models/AskDocCheckout.js';
import logger from '../utils/logger.js';
import { notifyBookingDoctors } from '../sockets/index.js';

export const addReview = async (req, res) => {
  try {
    const { appointmentId, rating, comment = '', dismiss } = req.body;
    if (typeof appointmentId !== 'string' || !/^[a-f\d]{24}$/i.test(appointmentId) ||
        (dismiss !== true && (!Number.isInteger(rating) || rating < 1 || rating > 5 ||
          typeof comment !== 'string' || comment.length > 500))) {
      return res.status(400).json({ message: 'Choose a rating from 1 to 5 and use at most 500 characters.' });
    }
    const patient = await Patient.findOne({ user: req.user._id });
    if (!patient) return res.status(404).json({ message: 'Patient profile not found.' });
    const filter = { _id: appointmentId, patient: patient._id, status: 'Completed' };
    const visit = await Appointment.findOne(filter);
    if (!visit?.doctor) return res.status(404).json({ message: 'Completed appointment not found.' });
    if (dismiss === true) {
      await Appointment.updateOne(filter, { $set: { feedbackDismissed: true } });
      return res.json({ dismissed: true });
    }
    await Review.create({ appointment: visit._id, doctor: visit.doctor, patient: patient._id, rating, comment: comment.trim() });
    // Public listings cache the rating. The private dashboard reads reviews directly.
    try {
      const [stats] = await Review.aggregate([
        { $match: { doctor: visit.doctor } },
        { $group: { _id: null, averageRating: { $avg: '$rating' }, totalReviews: { $sum: 1 } } },
      ]);
      await Doctor.updateOne({ _id: visit.doctor, $or: [
        { totalReviews: { $lte: stats.totalReviews } }, { totalReviews: { $exists: false } },
      ] }, { $set: { averageRating: stats.averageRating, totalReviews: stats.totalReviews } });
    } catch {
      logger.warn('Could not refresh doctor rating', { doctorId: visit.doctor });
    }
    return res.status(201).json({ submitted: true });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'Feedback was already submitted for this visit.' });
    logger.error('addReview failed', { errorName: error.name });
    return res.status(500).json({ message: 'Could not save your feedback.' });
  }
};

export const getPerformance = async (req, res) => {
  try {
    const doctor = await Doctor.findOne({ user: req.user._id });
    if (!doctor) return res.status(404).json({ message: 'Doctor profile not found.' });
    const visits = await Appointment.find({ doctor: doctor._id, status: 'Completed' })
      .select('mode consultationFee patient guestUser').lean();
    const ids = visits.map(v => v._id);
    const [payments, checkouts, reviews] = await Promise.all([
      Payment.find({ appointment: { $in: ids }, currency: 'INR', status: 'Completed' })
        .select('appointment amount').lean(),
      AskDocCheckout.find({ _id: { $in: ids }, doctor: doctor._id, status: 'confirmed' })
        .select('amount').lean(),
      Review.find({ doctor: doctor._id }).select('rating comment createdAt').sort({ createdAt: -1 }).lean(),
    ]);
    // Scheduled payments use rupees, AskDoc stores paise. Count each appointment once.
    const paid = new Map();
    for (const p of payments) paid.set(String(p.appointment), Math.round(p.amount * 100));
    for (const p of checkouts) paid.set(String(p._id), p.amount);
    const online = visits.filter(v => v.mode === 'Online').length;
    const patients = new Set(visits.map(v => v.patient || v.guestUser).filter(Boolean).map(String));
    return res.set('Cache-Control', 'private, no-store').json({
      online, clinic: visits.length - online, patients: patients.size,
      fees: visits.reduce((sum, v) => sum + Math.round((v.consultationFee ?? 0) * 100), 0) / 100,
      missingFees: visits.filter(v => v.consultationFee == null).length,
      collected: [...paid.values()].reduce((sum, value) => sum + value, 0) / 100,
      paidVisits: paid.size,
      reviews: reviews.map(({ _id, rating, comment, createdAt }) => ({ id: _id, rating, comment, createdAt })),
    });
  } catch (error) {
    logger.error('Doctor performance unavailable', { errorName: error.name });
    return res.status(500).json({ message: 'Could not load your performance.' });
  }
};
