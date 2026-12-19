import express from 'express';
import {
  bookAppointment,
  retryAppointmentZoom,
  getPatientAppointments,
  getDoctorAppointments,
  getAppointmentHostLink,
  updateAppointmentStatus
} from '../controllers/appointment.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { validateRequest } from '../middleware/validate.middleware.js';
import { bookAppointmentSchema, updateStatusSchema } from '../validations/appointment.validation.js';

const router = express.Router();

// --- PATIENT ROUTES ---
// Book a new appointment
router.post('/', protect, authorizeRoles('Patient'), validateRequest(bookAppointmentSchema), bookAppointment);
router.post('/:id/zoom', protect, authorizeRoles('Patient'), retryAppointmentZoom);
// View upcoming schedule
router.get('/my-appointments', protect, authorizeRoles('Patient'), getPatientAppointments);

// --- DOCTOR ROUTES ---
// View patients who booked them
router.get('/doctor-schedule', protect, authorizeRoles('Doctor'), getDoctorAppointments);
// Accept/Complete/Cancel an appointment
router.get('/:id/zoom-host-link', protect, authorizeRoles('Doctor'), getAppointmentHostLink);
router.put('/:id/status', protect, authorizeRoles('Doctor'), validateRequest(updateStatusSchema), updateAppointmentStatus);

export default router;