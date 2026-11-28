import Appointment from '../models/Appointment.js';
import Doctor from '../models/Doctor.js';
import Notification from '../models/Notification.js';
import { sendRealTimeNotification } from '../sockets/notification.socket.js';
import { sendEmailNotification } from '../services/email.service.js';
import { sendSms } from '../services/sms.service.js';
import { createZoomMeeting } from '../services/zoom.service.js';
import logger from '../utils/logger.js';

const clientMessage = (err) =>
  process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message;

const buildAppointmentStartTime = (dateValue, timeSlot) => {
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return null;

  if (typeof timeSlot === 'string' && /^\d{2}:\d{2}$/.test(timeSlot)) {
    const [hours, minutes] = timeSlot.split(':').map(Number);
    date.setHours(hours, minutes, 0, 0);
  }

  return date.toISOString();
};

// @desc    Book a new appointment
// @route   POST /api/appointments
// @access  Private (Patient only)
export const bookAppointment = async (req, res) => {
  try {
    // FIX: Accept both 'doctor' and 'doctorId' to match the frontend payload perfectly
    const doctorId = req.body.doctorId || req.body.doctor;
    const { date, timeSlot, testName } = req.body;

    // `actingFor` resolves the acting profile (self or an authorized dependent)
    // before this handler runs, so booking is always attributed to the profile
    // the user is currently acting for.
    const patient = req.patient;
    if (!patient) {
      return res.status(404).json({ message: 'Patient profile not found' });
    }

    const doctor = await Doctor.findById(doctorId);
    if (!doctor) {
      return res.status(404).json({ message: 'Doctor not found' });
    }

    const existingAppointment = await Appointment.findOne({
      doctor: doctorId,
      date,
      timeSlot,
      status: { $in: ['Scheduled', 'Accepted'] },
    });

    if (existingAppointment) {
      return res.status(400).json({ message: 'This time slot is already booked.' });
    }

    const appointment = await Appointment.create({
      patient: patient._id,
      doctor:  doctorId,
      date,
      timeSlot,
      testName
    });

    res.status(201).json(appointment);
  } catch (error) {
    logger.error('bookAppointment failed', { userId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Get logged in patient's appointments
// @route   GET /api/appointments/my-appointments
export const getPatientAppointments = async (req, res) => {
  try {
    // The acting profile (self or authorized dependent) owns these appointments.
    const patient = req.patient;
    if (!patient) {
      return res.status(404).json({ message: 'Patient profile not found' });
    }

    const appointments = await Appointment.find({ patient: patient._id })
      .populate({
        path: 'doctor',
        // FIX: Added all the new fields so the frontend can see the hospital details!
        select: 'specialization designation hospitalName workingLocation consultationFee',
        populate: {
          path:   'user',
          select: 'firstName lastName email phone',
        },
      })
      .sort({ date: 1, timeSlot: 1 });

    res.json(appointments);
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

    const appointments = await Appointment.find({ doctor: doctor._id })
      .populate({
        path:   'patient',
        select: 'medicalHistory',
        populate: {
          path:   'user',
          select: 'firstName lastName email phone',
        },
      })
      .sort({ date: 1, timeSlot: 1 });

    res.json(appointments);
  } catch (error) {
    logger.error('getDoctorAppointments failed', { userId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Update appointment status (Accept/Reject/Completed/Cancelled)
// @route   PUT /api/appointments/:id/status
// @access  Private (Doctor only)
export const updateAppointmentStatus = async (req, res) => {
  try {
    const { status } = req.body;

    const appointment = await Appointment.findById(req.params.id)
      .populate({
        path:    'patient',
        populate: { path: 'user', select: '_id email firstName lastName phone' }
      })
      .populate({
        path:   'doctor',
        select: 'specialization user',
        populate: { path: 'user', select: 'firstName lastName phone email' },
      });

    if (!appointment) {
      return res.status(404).json({ message: 'Appointment not found' });
    }

    const previousStatus = appointment.status;
    if (previousStatus === status) {
      return res.status(200).json({
        message: `Appointment is already marked as ${status}.`,
        appointment,
      });
    }

    const isAcceptTransition = status === 'Accepted' && previousStatus !== 'Accepted';

    // 1. Update Database Status
    appointment.status = status;

    if (isAcceptTransition && !appointment.meetingLink) {
      const doctorName  = appointment.doctor?.user
        ? `Dr. ${appointment.doctor.user.firstName} ${appointment.doctor.user.lastName}`
        : 'Doctor';
      const patientName = appointment.patient?.user
        ? `${appointment.patient.user.firstName} ${appointment.patient.user.lastName || ''}`.trim()
        : 'Patient';

      const meeting = await createZoomMeeting({
        doctorName,
        patientName,
        startTime: buildAppointmentStartTime(appointment.date, appointment.timeSlot),
      });

      appointment.meetingId   = meeting.meetingId;
      appointment.meetingLink = meeting.joinUrl;
      appointment.startUrl    = meeting.startUrl;
      appointment.password    = meeting.password;
      appointment.provider    = meeting.provider;
    }

    await appointment.save();

    const baseMessage  = `Your appointment for ${appointment.testName || 'Consultation'} has been marked as ${status}.`;
    const zoomDetails  = status === 'Accepted' && appointment.meetingLink
      ? ` Join via Zoom: ${appointment.meetingLink}${appointment.password ? ` | Password: ${appointment.password}` : ''}`
      : '';
    const message      = `${baseMessage}${zoomDetails}`;

    const doctorZoomLink  = appointment.startUrl || appointment.meetingLink;
    const doctorMessage   = `You accepted an appointment for ${appointment.testName || 'Consultation'}.${doctorZoomLink ? ` Zoom link: ${doctorZoomLink}` : ''}${appointment.password ? ` | Password: ${appointment.password}` : ''}`;

    // 2. Create In-App Notification
    await Notification.create({
      recipient: appointment.patient.user._id,
      message,
      type: 'Appointment'
    });

    // 3. Emit Real-time Socket Event
    if (appointment.patient.user._id) {
      // sendRealTimeNotification is now safe and handles its own errors internally.
      sendRealTimeNotification(appointment.patient.user._id.toString(), message);
    }

    if (isAcceptTransition && appointment.doctor?.user?._id) {
      await Notification.create({
        recipient: appointment.doctor.user._id,
        message:   doctorMessage,
        type:      'Appointment',
      });

      sendRealTimeNotification(appointment.doctor.user._id.toString(), doctorMessage);
    }

    // 4. SAFE Email Handling — email failures must not fail the entire status update.
    try {
      if (appointment.patient.user.email) {
        await sendEmailNotification(
          appointment.patient.user.email,
          'Appointment Status Update - OejaSwasthSetu',
          message
        );
      }
    } catch (emailErr) {
      logger.warn('Appointment email notification failed — status update still saved', {
        appointmentId: appointment._id,
        error: emailErr,
      });
    }

    // 5. SAFE SMS Handling for registered users (phone on User profile)
    try {
      const patientPhone = appointment.patient?.user?.phone;
      if (patientPhone) {
        await sendSms(patientPhone, message);
      }
    } catch (smsErr) {
      logger.warn('Appointment SMS notification failed — status update still saved', {
        appointmentId: appointment._id,
        error: smsErr,
      });
    }

    res.json({
      message:     `Appointment ${status} and notifications saved.`,
      appointment
    });

  } catch (error) {
    logger.error('updateAppointmentStatus failed', {
      appointmentId: req.params.id,
      userId:        req.user?._id,
      error,
    });
    res.status(500).json({ message: clientMessage(error) });
  }
};