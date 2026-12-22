import Appointment from '../models/Appointment.js';
import Prescription from '../models/Prescription.js';
import Review from '../models/Review.js';
import Patient from '../models/Patient.js';
import Doctor from '../models/Doctor.js';
import Notification from '../models/Notification.js';
import { sendRealTimeNotification } from '../sockets/notification.socket.js';
import { sendEmailNotification } from '../services/email.service.js';
import { sendSms } from '../services/sms.service.js';
import { createZoomMeeting, getZoomHostLink, hasZoomMeeting, zoomConfigured } from '../services/zoom.service.js';
import logger from '../utils/logger.js';
import { appointmentSlotStart, localDateString, bookingDates, dayStartUtc, dayEndUtc, overlapsAppointment, slotMinutes, slotsForDate } from '../utils/appointmentSlots.js';

import { appointmentPricing } from '../utils/appointmentPricing.js';

const clientMessage = (err) =>
  process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message;

const validId = (id) => /^[a-f\d]{24}$/i.test(id);
const publicAppointment = (appointment) => {
  const { startUrl, zoomProvisioningUntil, meetingLink, password, ...details } = appointment.toObject();
  const videoReady = details.mode === 'Online' && details.status === 'Accepted' && hasZoomMeeting(appointment);
  return { ...details, videoReady, meetingLink: videoReady ? meetingLink : '', password: videoReady ? password : '' };
};

// @desc    Book a new appointment
// @route   POST /api/appointments
// @access  Private (Patient only)
export const bookAppointment = async (req, res) => {
  try {
    // FIX: Accept both 'doctor' and 'doctorId' to match the frontend payload perfectly
    const doctorId = req.body.doctorId || req.body.doctor;
    const { timeSlot, testName, durationMinutes = 5, expectedFee } = req.body;
    const mode = req.body.mode || 'Offline';
    if (mode === 'Online' && !zoomConfigured()) {
      return res.status(503).json({ code: 'ZOOM_UNAVAILABLE', message: 'Online booking is temporarily unavailable. Please try again later.' });
    }
    const dateStr = new Date(req.body.date).toISOString().slice(0, 10);
    const date = dayStartUtc(dateStr); // the calendar day, stored as UTC midnight

    const patient = await Patient.findOne({ user: req.user._id });
    if (!patient) {
      return res.status(404).json({ message: 'Patient profile not found' });
    }

    const doctor = await Doctor.findOne({ _id: doctorId, verificationStatus: 'Approved', isVerified: true });
    if (!doctor) {
      return res.status(404).json({ message: 'Doctor not found' });
    }

    if (!bookingDates().includes(dateStr)) {
      return res.status(400).json({ message: 'Appointments can only be booked for the next 7 days.' });
    }

    const modes = doctor.consultationModes?.length ? doctor.consultationModes : ['Online', 'Offline'];
    if (!modes.includes(mode)) {
      return res.status(400).json({ message: `This doctor does not offer ${mode.toLowerCase()} appointments.` });
    }

    const step = slotMinutes(doctor);
    const price = appointmentPricing(doctor, step, mode).find((option) => option.durationMinutes === durationMinutes);
    if (!price || (expectedFee !== undefined && price.totalFee !== expectedFee)) {
      return res.status(409).json({
        code: 'APPOINTMENT_PRICING_CHANGED',
        message: 'The consultation duration or price changed. Refresh availability and review the new options.',
      });
    }

    // Booked slots are read from the db for that day; the slot must be one the doctor actually offers.
    const sameDay = await Appointment.find({
      doctor: doctorId,
      date: { $gte: date, $lt: dayEndUtc(dateStr) },
      status: { $in: ['Scheduled', 'Accepted'] },
    }).select('timeSlot durationMinutes');
    if (overlapsAppointment(timeSlot, step, sameDay, step)) {
      return res.status(400).json({ message: 'This time slot is already booked.' });
    }
    if (!slotsForDate(doctor, dateStr).includes(timeSlot)) {
      return res.status(400).json({ message: 'The doctor is not available at that date and time.' });
    }

    const appointment = await Appointment.create({
      patient: patient._id,
      doctor:  doctorId,
      date,
      timeSlot,
      mode,
      testName,
      durationMinutes,
      consultationFee: price.totalFee,
      baseConsultationFee: price.baseFee,
      additionalConsultationFee: price.additionalFee,
    });

    res.status(201).json(appointment);
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(400).json({ message: 'This time slot is already booked.' });
    }
    logger.error('bookAppointment failed', { userId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Get logged in patient's appointments
// @route   GET /api/appointments/my-appointments
export const getPatientAppointments = async (req, res) => {
  try {
    const patient = await Patient.findOne({ user: req.user._id });
    if (!patient) {
      return res.status(404).json({ message: 'Patient profile not found' });
    }

    const appointments = await Appointment.find({ patient: patient._id })
      .populate({
        path: 'doctor',
        // FIX: Added all the new fields so the frontend can see the hospital details!
        select: 'specialization designation hospitalName clinicName clinicAddress workingLocation consultationFee',
        populate: {
          path:   'user',
          select: 'firstName lastName email phone',
        },
      })
      .sort({ date: 1, timeSlot: 1 });

    const completed = appointments.filter(a => a.status === 'Completed').map(a => a._id);
    const reviewed = new Set(completed.length ? (await Review.distinct('appointment', {
      patient: patient._id, appointment: { $in: completed },
    })).map(String) : []);
    res.set('Cache-Control', 'private, no-store').json(appointments.map(a => ({
      ...publicAppointment(a), feedbackSubmitted: reviewed.has(String(a._id)),
    })));
  } catch (error) {
    logger.error('getPatientAppointments failed', { userId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Get logged in doctor's booked patient appointments
// @route   GET /api/appointments/doctor-schedule
export const getDoctorAppointments = async (req, res) => {
  try {
    const doctor = await Doctor.findOne({ user: req.user._id });
    if (!doctor) {
      return res.status(404).json({ message: 'Doctor profile not found' });
    }

    const history = req.query?.history === '1';
    const appointments = await Appointment.find({ doctor: doctor._id, ...(history && { status: 'Completed' }) })
      .populate({
        path:   'patient',
        select: 'user oejaId dateOfBirth',
        populate: {
          path:   'user',
          select: 'firstName lastName email phone',
        },
      })
      .sort({ date: 1, timeSlot: 1 });

    const rows = appointments.map(publicAppointment);
    if (history && rows.length) {
      const visits = new Map(rows.map(row => [String(row._id), row]));
      const prescriptions = await Prescription.find({
        doctor: doctor._id, appointment: { $in: appointments.map(a => a._id) },
      }).select('appointment patient diagnosis medicines advice followUpDate').lean();
      for (const rx of prescriptions) {
        const visit = visits.get(String(rx.appointment));
        if (visit?.patient?._id && String(visit.patient._id) === String(rx.patient)) {
          (visit.prescriptions ??= []).push(rx);
        }
      }
    }
    res.set('Cache-Control', 'private, no-store').json(rows);
  } catch (error) {
    logger.error('getDoctorAppointments failed', { userId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Update appointment status (Accept/Reject/Completed/Cancelled)
// @route   PUT /api/appointments/:id/status
// @access  Private (Doctor only)
export const updateAppointmentStatus = async (req, res) => {
  let lease;
  try {
    const { status } = req.body;
    if (!validId(req.params.id)) return res.status(404).json({ message: 'Appointment not found' });
    const doctor = await Doctor.findOne({ user: req.user._id }).select('slotDuration user');
    if (!doctor) return res.status(404).json({ message: 'Doctor profile not found' });

    const appointment = await Appointment.findOne({ _id: req.params.id, doctor: doctor._id })
      .populate({ path: 'patient', populate: { path: 'user', select: '_id email phone' } });
    if (!appointment) return res.status(404).json({ message: 'Appointment not found' });

    const provision = status === 'Accepted' && appointment.mode === 'Online' && !hasZoomMeeting(appointment);
    const response = () => res.set('Cache-Control', 'private, no-store').json({
      message: `Appointment ${status}.`, appointment: publicAppointment(appointment),
    });
    // Retain Accepted for slot uniqueness, patient joining and Zoom host access.
    if (status === 'Live') {
      if (appointment.status !== 'Accepted') return res.status(409).json({ message: 'Only approved visits can start.' });
      if (appointment.visitStartedAt) return response();
      const start = appointment.testName === 'AskDoc consultation' ? appointment.date
        : appointmentSlotStart(appointment.date, appointment.timeSlot);
      const now = new Date();
      if (!start || localDateString(start) !== localDateString(now)) {
        return res.status(409).json({ message: 'Start the visit on the appointment date.' });
      }
      const saved = await Appointment.updateOne(
        { _id: appointment._id, doctor: doctor._id, status: 'Accepted', visitStartedAt: null },
        { $set: { visitStartedAt: now } },
      );
      if (!saved.matchedCount) return res.status(409).json({ message: 'Refresh the appointment and try again.' });
      appointment.visitStartedAt = now;
      return response();
    }
    if (appointment.status === status && !provision) return response();
    if (status === 'Rejected' && appointment.status !== 'Scheduled') {
      return res.status(409).json({ message: 'This request has already been handled.' });
    }
    if (status === 'Accepted' && !['Scheduled', 'Accepted'].includes(appointment.status)) {
      return res.status(409).json({ message: 'This appointment can no longer be accepted.' });
    }
    const selector = { _id: appointment._id, doctor: doctor._id, status: appointment.status };
    const update = { status };
    if (status === 'Completed') update.completedAt = new Date();
    if (provision) {
      const startTime = appointmentSlotStart(appointment.date, appointment.timeSlot);
      if (!startTime) return res.status(409).json({ message: 'This appointment has an invalid time slot.' });
      const holdUntil = new Date(Date.now() + 60_000);
      // An accepted legacy booking can be repaired without changing its status.
      // Match its previous meeting fields so a competing repair cannot recreate it.
      if (appointment.status === 'Accepted') {
        selector.meetingId = appointment.meetingId || { $in: ['', null] };
        selector.meetingLink = appointment.meetingLink || { $in: ['', null] };
      }
      const claim = await Appointment.updateOne({
        ...selector, $or: [{ zoomProvisioningUntil: null }, { zoomProvisioningUntil: { $lte: new Date() } }],
      }, { $set: { zoomProvisioningUntil: holdUntil } }, { timestamps: false });
      if (!claim.matchedCount) return res.status(409).json({ message: 'The video meeting is already being prepared. Refresh shortly.' });
      lease = { _id: appointment._id, zoomProvisioningUntil: holdUntil };
      selector.zoomProvisioningUntil = holdUntil;
      const meeting = await createZoomMeeting({ startTime, durationMinutes: appointment.durationMinutes ?? slotMinutes(doctor) });
      Object.assign(update, { meetingId: meeting.meetingId, meetingLink: meeting.joinUrl, password: meeting.password, provider: meeting.provider });
    }
    const saved = await Appointment.updateOne(selector, { $set: update, $unset: { zoomProvisioningUntil: '' } });
    if (!saved.matchedCount) return res.status(409).json({ message: 'The appointment changed. Refresh and try again.' });
    lease = undefined;
    appointment.set(update);

    const message = `Your appointment for ${appointment.testName || 'Consultation'} has been marked as ${status}.` +
      (status === 'Accepted' && appointment.mode === 'Online' ? ' Open your appointment in Oeja to join Zoom.' : '');
    const patient = appointment.patient?.user;
    const notify = async (recipient, text) => {
      await Notification.create({ recipient, message: text, type: 'Appointment', relatedId: appointment._id });
      sendRealTimeNotification(String(recipient), text);
    };
    const results = await Promise.allSettled([
      patient?._id && notify(patient._id, message),
      patient?.email && sendEmailNotification(patient.email, 'Appointment Status Update - OejaSwasthSetu', message),
      patient?.phone && sendSms(patient.phone, message),
      status === 'Accepted' && notify(req.user._id, 'Your appointment was accepted. Open your schedule for details.'),
    ]);
    if (results.some((result) => result.status === 'rejected')) {
      logger.warn('Appointment notification delivery failed', { appointmentId: appointment._id });
    }
    return response();
  } catch (error) {
    if (error.code === 'ZOOM_UNAVAILABLE') return res.status(503).json({ code: error.code, message: error.message });
    logger.error('updateAppointmentStatus failed', { appointmentId: req.params.id, errorName: error.name, code: error.code });
    return res.status(500).json({ message: 'Could not update the appointment.' });
  } finally {
    if (lease) await Appointment.updateOne(lease, { $unset: { zoomProvisioningUntil: '' } }, { timestamps: false })
      .catch(() => logger.warn('Appointment video reservation could not be released', { appointmentId: req.params.id }));
  }
};

export const getAppointmentHostLink = async (req, res) => {
  try {
    res.set('Cache-Control', 'private, no-store');
    if (!validId(req.params.id)) return res.status(404).json({ message: 'Appointment not found' });
    const doctor = await Doctor.findOne({ user: req.user._id }).select('_id');
    const filter = { _id: req.params.id, doctor: doctor?._id };
    const appointment = doctor && await Appointment.findOne(filter);
    if (!appointment) return res.status(404).json({ message: 'Appointment not found' });
    if (appointment.mode !== 'Online' || appointment.status !== 'Accepted' || !hasZoomMeeting(appointment)) {
      return res.status(409).json({ message: 'A confirmed Zoom meeting is required for this appointment.' });
    }
    const url = await getZoomHostLink(appointment.meetingId);
    if (!await Appointment.exists({ ...filter, status: 'Accepted', meetingId: appointment.meetingId })) {
      return res.status(409).json({ message: 'The appointment changed. Refresh and try again.' });
    }
    return res.json({ url });
  } catch (error) {
    if (error.code === 'ZOOM_UNAVAILABLE') return res.status(503).json({ code: error.code, message: error.message });
    logger.error('getAppointmentHostLink failed', { errorName: error.name });
    return res.status(500).json({ message: 'Could not start the video consultation.' });
  }
};
