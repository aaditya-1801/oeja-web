import Review from '../models/Review.js';
import Appointment from '../models/Appointment.js';

export const addReview = async (req, res) => {
  try {
    const { doctorId, rating, comment } = req.body;
    // Check if patient actually had a completed appointment with this doctor
    const hasCompletedAppt = await Appointment.findOne({
      patient: req.user.patientProfile, // Assuming patientProfile ID is in req.user
      doctor: doctorId,
      status: 'Completed'
    });

    if (!hasCompletedAppt) {
      return res.status(403).json({ message: "You can only review doctors after a completed appointment." });
    }

    const review = await Review.create({
      patient: req.user.patientProfile,
      doctor: doctorId,
      rating,
      comment
    });
    res.status(201).json(review);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};