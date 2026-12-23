import mongoose from 'mongoose';
import Doctor from '../models/Doctor.js';
import Review from '../models/Review.js';
import Appointment from '../models/Appointment.js';
import logger from '../utils/logger.js';
import { notifyBookingDoctors } from '../sockets/index.js';
import { bookingDates, dayStartUtc, dayEndUtc, openingSlots, overlapsAppointment, slotMinutes, weekdayOf } from '../utils/appointmentSlots.js';

import { appointmentPricing, isConsultationAmount } from '../utils/appointmentPricing.js';

const clientMessage = (err) =>
  process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message;

// @desc    Get logged-in doctor's profile
// @route   GET /api/doctors/profile
// @access  Private (Doctor only)
export const getDoctorProfile = async (req, res) => {
  try {
    const doctor = await Doctor.findOne({ user: req.user._id }).populate(
      'user',
      'firstName lastName email phone role'
    );

    if (!doctor) {
      return res.status(404).json({ message: 'Doctor profile not found' });
    }

    res.json(doctor);
  } catch (error) {
    logger.error('getDoctorProfile failed', { userId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Update doctor's professional profile
// @route   PUT /api/doctors/profile
// @access  Private (Doctor only)
export const updateDoctorProfile = async (req, res) => {
  try {
    const { specialization, hospital, designation, bio } = req.body;
    const fees = [
      ['consultationFee', 'First 5 minutes'],
      ['clinicConsultationFee', 'Clinic visit'],
      ['appointmentExtra5Fee', 'Additional 5 minutes'],
      ['appointmentExtra10Fee', 'Additional 10 minutes'],
    ];

    const doctor = await Doctor.findOne({ user: req.user._id });

    if (!doctor) {
      return res.status(404).json({ message: 'Doctor profile not found' });
    }

    // Update fields if they are provided in the request body
    doctor.specialization  = specialization  || doctor.specialization;
    for (const [field, label] of fees) {
      const input = req.body[field];
      if (input === undefined) continue;
      if (field === 'clinicConsultationFee' && doctor.consultationModes?.length === 1) {
        return res.status(400).json({ message: 'A separate clinic fee is only available for doctors offering both modes.' });
      }
      const optional = field.startsWith('appointmentExtra');
      if (input === null || (typeof input === 'string' && input.trim() === '')) {
        if (optional) doctor[field] = undefined;
        continue;
      }
      const amount = typeof input === 'string' ? Number(input) : input;
      if (!isConsultationAmount(amount)) {
        return res.status(400).json({ message: `${label} must be a non-negative amount with up to two decimal places.` });
      }
      doctor[field] = amount;
    }
    const { profilePhoto, spokenLanguages, workingLocation, experienceYears } = req.body;
    if (profilePhoto !== undefined) {
      const cloud = process.env.CLOUDINARY_CLOUD_NAME;
      if (typeof profilePhoto !== 'string' || (profilePhoto && (!cloud ||
          !profilePhoto.startsWith('https://res.cloudinary.com/' + cloud + '/image/upload/') ||
          !/\.(png|jpe?g)$/i.test(profilePhoto) || profilePhoto.length > 1024))) {
        return res.status(400).json({ message: 'Please upload a JPG or PNG profile photo.' });
      }
      doctor.profilePhoto = profilePhoto;
    }
    if (spokenLanguages !== undefined) {
      if (!Array.isArray(spokenLanguages) || spokenLanguages.length > 20 ||
          spokenLanguages.some(language => typeof language !== 'string' || !language.trim() || language.length > 50)) {
        return res.status(400).json({ message: 'Check the language list.' });
      }
      doctor.spokenLanguages = spokenLanguages;
    }
    if (experienceYears !== undefined) {
      if (!Number.isInteger(experienceYears) || experienceYears < 0 || experienceYears > 100) {
        return res.status(400).json({ message: 'Check years of experience.' });
      }
      doctor.experienceYears = experienceYears;
    }
    if (typeof workingLocation === 'string') doctor.workingLocation = workingLocation.trim();
    if (typeof hospital === 'string' && hospital.trim()) doctor.clinicName = hospital.trim();
    if (typeof designation === 'string') doctor.designation = designation.trim();
    if (typeof bio === 'string') doctor.bio = bio.trim();

    if (req.body.completeSetup === true) {
      const offersClinic = !doctor.consultationModes?.length || doctor.consultationModes.includes('Offline');
      const required = [
        doctor.specialization, doctor.designation, doctor.workingLocation, doctor.bio,
        ...(offersClinic ? [doctor.clinicName] : []),
      ];
      if (required.some(value => typeof value !== 'string' || !value.trim()) ||
          !Number.isInteger(doctor.experienceYears) || doctor.experienceYears < 0 ||
          !doctor.spokenLanguages?.some(language => typeof language === 'string' && language.trim()) ||
          !isConsultationAmount(doctor.consultationFee)) {
        return res.status(400).json({ message: 'Complete your professional details, consultation fees and spoken languages before finishing setup.' });
      }
      if (!doctor.profileSetupCompletedAt) doctor.profileSetupCompletedAt = new Date();
    }
    const updatedDoctor = await doctor.save();
    notifyBookingDoctors();
    res.json(updatedDoctor);
  } catch (error) {
    logger.error('updateDoctorProfile failed', { userId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Get all verified doctors for patient booking
// @route   GET /api/doctors
// @access  Private (Patients, Admins, Partners)
export const getAllDoctors = async (req, res) => {
  try {
    // Only return doctors that have been approved and verified by Admin.
    // This prevents patients from seeing or booking with pending/rejected doctors.
    const isPatient = req.user?.role === 'Patient';
    const mode = req.query?.consultationMode;
    if (mode !== undefined && mode !== 'Online' && mode !== 'Offline') {
      return res.status(400).json({ message: 'Invalid consultation mode.' });
    }
    const booking = req.query?.booking === 'true' || !!mode;
    let query = Doctor.find({
      // The recurring schedule covers each weekday once in the seven-day booking window.
      ...(booking && { 'availability.isAvailable': true }),
      ...(mode && { consultationModes: mode }),
      verificationStatus: 'Approved',
      isVerified: true,
    });
    // Patients only get public profile fields: never registration documents (licence / ID proofs) or the doctor's contact details.
    if (isPatient) {
      query = query.select('specialization designation clinicName clinicAddress clinicLatitude clinicLongitude workingLocation qualifications experienceYears consultationFee clinicConsultationFee profilePhoto spokenLanguages bio averageRating totalReviews consultationModes isOnline')
        .populate('user', 'firstName lastName');
    } else {
      query = query.populate('user', 'firstName lastName email phone');
    }
    if (booking && isPatient) {
      const doctors = await query.lean();
      // Reviews are stored independently of the profile. Read one summary per doctor.
      const ratings = doctors.length ? await Review.aggregate([
        { $match: { doctor: { $in: doctors.map((doctor) => doctor._id) } } },
        { $group: { _id: '$doctor', averageRating: { $avg: '$rating' }, totalReviews: { $sum: 1 } } },
      ]) : [];
      const byDoctor = new Map(ratings.map((row) => [String(row._id), row]));
      for (const doctor of doctors) {
        const rating = byDoctor.get(String(doctor._id));
        if (rating) {
          doctor.averageRating = rating.averageRating;
          doctor.totalReviews = rating.totalReviews;
        }
      }
      return res.set('Cache-Control', 'private, no-store').json(doctors);
    }
    const doctors = await query;

    res.json(doctors);
  } catch (error) {
    logger.error('getAllDoctors failed', { userId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Get unique patients who have booked with this doctor
// @route   GET /api/doctors/my-patients
// @access  Private (Doctor only)
export const getMyPatients = async (req, res) => {
  try {
    const doctor = await Doctor.findOne({ user: req.user._id });

    if (!doctor) {
      return res.status(404).json({ message: 'Doctor profile not found' });
    }

    const appointments = await Appointment.find({ doctor: doctor._id })
      .populate({
        path:    'patient',
        populate: {
          path:   'user',
          select: 'firstName lastName email phone gender'
        }
      });

    const uniquePatientsMap = new Map();

    appointments.forEach((apt) => {
      if (apt.patient && apt.patient._id) {
        const patientId = apt.patient._id.toString();
        if (!uniquePatientsMap.has(patientId)) {
          uniquePatientsMap.set(patientId, apt.patient);
        }
      }
    });

    const patientList = Array.from(uniquePatientsMap.values());

    res.json(patientList);
  } catch (error) {
    logger.error('getMyPatients failed', { userId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Get logged-in doctor's schedule/availability
// @route   GET /api/doctors/schedule
// @access  Private (Doctor only)
export const getDoctorSchedule = async (req, res) => {
  try {
    const doctor = await Doctor.findOne({ user: req.user._id });
    if (!doctor) {
      return res.status(404).json({ message: 'Doctor profile not found' });
    }

    res.json({
      slotDuration: doctor.slotDuration,
      availability: doctor.availability || []
    });
  } catch (error) {
    logger.error('getDoctorSchedule failed', { userId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Update doctor's schedule/availability
// @route   PUT /api/doctors/schedule
// @access  Private (Doctor only)
export const updateDoctorSchedule = async (req, res) => {
  try {
    const { availability, slotDuration } = req.body;

    const doctor = await Doctor.findOne({ user: req.user._id });
    if (!doctor) {
      return res.status(404).json({ message: 'Doctor profile not found' });
    }

    if (availability)  doctor.availability  = availability;
    if (slotDuration)  doctor.slotDuration   = slotDuration;

    await doctor.save();

    notifyBookingDoctors();
    res.json({ message: 'Schedule updated successfully', doctor });
  } catch (error) {
    logger.error('updateDoctorSchedule failed', { userId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Get all verified doctors who are currently online (for AskDoc)
// @route   GET /api/askdoc/doctors/available
// @access  Private (Patient or Guest)
export const getAvailableDoctors = async (req, res) => {
  try {
    const doctors = await Doctor.find({
      isOnline:           true,
      isVerified:         true,
      verificationStatus: 'Approved',
    }).populate('user', 'firstName lastName phone');

    if (!doctors.length) {
      return res.status(200).json({
        message: 'No doctors are available at the moment. Please try again shortly.',
        doctors: []
      });
    }

    // Return only what the frontend needs for the selection screen
    const result = doctors.map(doc => ({
      _id:            doc._id,
      name:           `${doc.user.firstName} ${doc.user.lastName}`,
      specialization: doc.specialization,
      experienceYears: doc.experienceYears,
      consultationFee: doc.consultationFee,
      averageRating:  doc.averageRating,
      totalReviews:   doc.totalReviews,
      bio:            doc.bio,
    }));

    res.status(200).json({ doctors: result });
  } catch (error) {
    logger.error('getAvailableDoctors failed', { error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Doctor toggles their online status for AskDoc
// @route   PUT /api/doctors/online-status
// @access  Private (Doctor only)
export const toggleOnlineStatus = async (req, res) => {
  try {
    const { isOnline } = req.body;

    if (typeof isOnline !== 'boolean') {
      return res.status(400).json({ message: 'isOnline must be a boolean' });
    }

    const doctor = await Doctor.findOne({ user: req.user._id });
    if (!doctor) {
      return res.status(404).json({ message: 'Doctor profile not found' });
    }

    doctor.isOnline = isOnline;
    await doctor.save();
    notifyBookingDoctors();

    res.status(200).json({
      message:  `You are now ${isOnline ? 'online' : 'offline'}`,
      isOnline: doctor.isOnline
    });
  } catch (error) {
    logger.error('toggleOnlineStatus failed', { userId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Bookable dates and time slots for ONE doctor, from that doctor's own schedule and existing bookings
// @route   GET /api/doctors/:id/availability  (today + next 6 days)
// @access  Private (Patient)
export const getDoctorAvailability = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid doctor id' });
    }
    const doctor = await Doctor.findOne({ _id: req.params.id, verificationStatus: 'Approved', isVerified: true });
    if (!doctor) return res.status(404).json({ message: 'Doctor not found' });

    const now = new Date();
    const dates = bookingDates(now); // today + the next 6 days

    const booked = await Appointment.find({
      doctor: doctor._id,
      date: { $gte: dayStartUtc(dates[0]), $lt: dayEndUtc(dates[dates.length - 1]) },
      status: { $in: ['Scheduled', 'Accepted'] },
    }).select('date timeSlot durationMinutes');
    const bookedByDate = new Map();
    for (const a of booked) {
      const key = a.date.toISOString().slice(0, 10);
      if (!bookedByDate.has(key)) bookedByDate.set(key, []);
      bookedByDate.get(key).push(a);
    }

    const step = slotMinutes(doctor);
    const mode = req.query?.mode;
    if (mode !== undefined && mode !== 'Online' && mode !== 'Offline') {
      return res.status(400).json({ message: 'Invalid consultation mode.' });
    }
    const pricingOptions = appointmentPricing(doctor, step, mode);
    const days = [];
    for (const date of dates) {
      const slots = openingSlots(doctor, date, now);
      if (!slots.length) continue;
      const existing = bookedByDate.get(date) || [];
      const rule = doctor.availability.find((a) => a.day === weekdayOf(date));
      const bookedSlots = slots.filter((slot) => overlapsAppointment(slot, step, existing, step));
      days.push({ date, day: rule.day, startTime: rule.startTime, endTime: rule.endTime, slots, bookedSlots });
    }

    res.json({
      doctorId: String(doctor._id),
      slotDuration: step,
      pricingOptions,
      modes: doctor.consultationModes?.length ? doctor.consultationModes : ['Online', 'Offline'],
      days,
    });
  } catch (error) {
    logger.error('getDoctorAvailability failed', { userId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};
