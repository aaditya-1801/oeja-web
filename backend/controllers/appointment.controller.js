import { confirmedAppointment, publicAppointment } from '../services/appointmentConfirmation.service.js';
import Appointment from '../models/Appointment.js';
import Prescription from '../models/Prescription.js';
import Review from '../models/Review.js';
import Patient from '../models/Patient.js';
import Doctor from '../models/Doctor.js';
import Notification from '../models/Notification.js';
import { sendRealTimeNotification } from '../sockets/notification.socket.js';
import { sendEmailNotification } from '../services/email.service.js';
import { sendSms } from '../services/sms.service.js';
import { createZoomMeeting, getZoomHostLink, zoomEndPermissionMissing, hasZoomMeeting, zoomConfigured } from '../services/zoom.service.js';
import logger from '../utils/logger.js';
import { notifyBookingSlots } from '../sockets/index.js';
import { appointmentSlotStart, localDateString, bookingDates, dayStartUtc, dayEndUtc, overlapsAppointment, slotMinutes, slotsForDate } from '../utils/appointmentSlots.js';

import { appointmentPricing } from '../utils/appointmentPricing.js';

const clientMessage = (err) =>
  process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message;

const validId = (id) => /^[a-f\d]{24}$/i.test(id);
async function sendConfirmation(res, appointment, status) {
  const current = await confirmedAppointment(appointment);
  if (!current) return res.status(409).json({ message: 'Appointment changed. Refresh your appointments.' });
  return res.status(status).set('Cache-Control', 'private, no-store').json(publicAppointment(current));
}

export const retryAppointmentZoom = async (req, res) => {
  try {
    const patient = await Patient.findOne({ user: req.user._id });
    const appointment = patient && validId(req.params.id) && await Appointment.findOne({
      _id: req.params.id, patient: patient._id, mode: 'Online',
      $or: [{ 'demoPayment.reference': { $exists: true } }, { paymentVerified: true }],
      status: { $in: ['Scheduled', 'Accepted'] },
    });
    if (!appointment) return res.status(404).json({ message: 'Online appointment not found.' });
    return await sendConfirmation(res, appointment, 200);
  } catch {
    return res.status(503).json({ message: 'Unable to prepare Zoom. Please try again.' });
  }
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
    const demo = req.body.demoPayment;
    if (testName === 'AskDoc consultation') return res.status(400).json({ message: 'Please use AskDoc for instant consultations.' });
    if (mode === 'Online' && !demo && !zoomConfigured()) {
      return res.status(503).json({ code: 'ZOOM_UNAVAILABLE', message: 'Online booking is temporarily unavailable. Please try again later.' });
    }
    const dateStr = new Date(req.body.date).toISOString().slice(0, 10);
    const date = dayStartUtc(dateStr); // the calendar day, stored as UTC midnight

    const patient = await Patient.findOne({ user: req.user._id });
    if (!patient) {
      return res.status(404).json({ message: 'Patient profile not found' });
    }

    if (demo) {
      // A response may have been lost after the slot was reserved.
      const existing = await Appointment.findOne({
        patient: patient._id, doctor: doctorId, date, timeSlot, mode, durationMinutes,
        'demoPayment.reference': demo.reference, status: { $in: ['Scheduled', 'Accepted'] },
      });
      if (existing) return await sendConfirmation(res, existing, 200);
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

    if (demo && (demo.method === 'free') !== (price.totalFee === 0)) {
      return res.status(400).json({ message: 'Invalid demo payment method for this fee.' });
    }
    const appointment = await Appointment.create({
      ...(demo && { confirmationDueAt: new Date(), demoPayment: { reference: demo.reference, method: demo.method, amount: price.totalFee, completedAt: new Date() } }),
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

    notifyBookingSlots(doctor._id);
    if (demo) return await sendConfirmation(res, appointment, 201);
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
        select: 'specialization designation qualifications hospitalName clinicName clinicAddress workingLocation consultationFee',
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

    const provision = status === 'Accepted' && appointment.mode === 'Online' && !hasZoomMeeting(appointment)
      && (!appointment.demoPayment || zoomConfigured());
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
    const approval = status === 'Accepted' && appointment.status === 'Scheduled' && appointment.testName !== 'AskDoc consultation';
    const update = { status, ...(approval && { approvalDueAt: new Date() }) };
    if (status === 'Completed') {
      if (appointment.mode === 'Online' && appointment.status !== 'Accepted') {
        return res.status(409).json({ message: 'Only confirmed online appointments can be completed.' });
      }
      update.completedAt = new Date();
      if (appointment.mode === 'Online') update.completionDueAt = update.completedAt;
    }
    if (provision) {
      const startTime = appointmentSlotStart(appointment.date, appointment.timeSlot);
      if (!startTime) return res.status(409).json({ message: 'This appointment has an invalid time slot.' });
      const holdUntil = new Date(Date.now() + 60_000);
      // Payment verification might have finished between the read and this claim.
      selector.meetingId = appointment.meetingId || { $in: ['', null] };
      selector.meetingLink = appointment.meetingLink || { $in: ['', null] };
      const claim = await Appointment.updateOne({
        ...selector, $or: [{ zoomProvisioningUntil: null }, { zoomProvisioningUntil: { $lte: new Date() } }],
      }, { $set: { zoomProvisioningUntil: holdUntil } }, { timestamps: false });
      if (!claim.matchedCount) return res.status(409).json({ message: 'The video meeting is already being prepared. Refresh shortly.' });
      lease = { _id: appointment._id, zoomProvisioningUntil: holdUntil };
      selector.zoomProvisioningUntil = holdUntil;
      const meeting = await createZoomMeeting({ startTime, durationMinutes: 5 });
      Object.assign(update, { meetingId: meeting.meetingId, meetingLink: meeting.joinUrl, password: meeting.password, provider: meeting.provider });
    }
    const saved = await Appointment.updateOne(selector, { $set: update, $unset: { zoomProvisioningUntil: '' } });
    if (!saved.matchedCount) return res.status(409).json({ message: 'The appointment changed. Refresh and try again.' });
    lease = undefined;
    appointment.set(update);
    notifyBookingSlots(doctor._id);

    if (status === 'Accepted' && !approval && appointment.testName !== 'AskDoc consultation') return response();
    const visit = appointment.mode === 'Online' ? 'online consultation' : 'clinic visit';
    const message = approval
      ? 'Your doctor approved your ' + visit + ' for ' + appointment.date.toISOString().slice(0, 10) + ' at ' + appointment.timeSlot + ' IST. Open My Appointments for details.'
      : `Your appointment for ${appointment.testName || 'Consultation'} has been marked as ${status}.` +
      (status === 'Accepted' && appointment.mode === 'Online' ? ' Open your appointment in Oeja to join Zoom.' : '');
    const patient = appointment.patient?.user;
    const notify = async (recipient, text) => {
      await Notification.create({ recipient, message: text, type: 'Appointment', relatedId: appointment._id });
      sendRealTimeNotification(String(recipient), text);
    };
    const results = await Promise.allSettled([
      patient?._id && notify(patient._id, message),
      !approval && !(status === 'Completed' && appointment.mode === 'Online') && patient?.email && sendEmailNotification(patient.email, 'Appointment Status Update - OejaSwasthSetu', message),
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
    const active = { ...filter, status: 'Accepted', meetingId: appointment.meetingId };
    if (appointment.testName !== 'AskDoc consultation') {
      // Arm the durable timer before handing the host a URL. Reopening cannot extend a running call.
      const now = new Date();
      await Appointment.updateOne({ ...active, zoomEndsAt: null, zoomCheckAt: null, zoomEndedAt: null }, {
        $set: { zoomCheckAt: now, zoomWatchUntil: new Date(now.getTime() + 2 * 3600_000) },
      }, { timestamps: false });
      active.zoomEndedAt = null;
      active.$or = [{ zoomEndsAt: null }, { zoomEndsAt: { $gt: now } }];
    }
    if (!await Appointment.exists(active)) {
      return res.status(409).json({ message: 'The appointment changed. Refresh and try again.' });
    }
    const manualEnd = appointment.testName !== 'AskDoc consultation' && zoomEndPermissionMissing();
    return res.json(manualEnd ? { url, manualEnd } : { url });
  } catch (error) {
    if (error.code === 'ZOOM_UNAVAILABLE') return res.status(503).json({ code: error.code, message: error.message });
    logger.error('getAppointmentHostLink failed', { errorName: error.name });
    return res.status(500).json({ message: 'Could not start the video consultation.' });
  }
};
