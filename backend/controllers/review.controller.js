import Review from '../models/Review.js';
import Appointment from '../models/Appointment.js';
import logger from '../utils/logger.js';
import { notifyBookingDoctors } from '../sockets/index.js';

const clientMessage = (err) =>
  process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message;

export const addReview = async (req, res) => {
  try {
    const { doctorId, rating, comment } = req.body;
    // Check if patient actually had a completed appointment with this doctor
    const hasCompletedAppt = await Appointment.findOne({
      patient: req.user.patientProfile, // Assuming patientProfile ID is in req.user
      doctor:  doctorId,
      status:  'Completed'
    });

    if (!hasCompletedAppt) {
      return res.status(403).json({ message: "You can only review doctors after a completed appointment." });
    }

    const review = await Review.create({
      patient: req.user.patientProfile,
      doctor:  doctorId,
      rating,
      comment
    });
    notifyBookingDoctors();
    res.status(201).json(review);
  } catch (error) {
    logger.error('addReview failed', { userId: req.user?._id, doctorId: req.body?.doctorId, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};