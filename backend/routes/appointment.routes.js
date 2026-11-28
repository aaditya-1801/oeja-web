import express from 'express';
import { 
  bookAppointment, 
  getPatientAppointments, 
  getDoctorAppointments, 
  updateAppointmentStatus 
} from '../controllers/appointment.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { actingFor, requirePermission } from '../middleware/family.middleware.js';
import { validateRequest } from '../middleware/validate.middleware.js';
import { bookAppointmentSchema, updateStatusSchema } from '../validations/appointment.validation.js';

const router = express.Router();

// --- PATIENT ROUTES ---
// Family context (S1): a guardian acting for a dependent books and views that
// dependent's appointments. `requirePermission` enforces the link grant; acting
// as yourself always passes.
// Book a new appointment
router.post('/', protect, authorizeRoles('Patient'), actingFor, requirePermission('bookAppointments'), validateRequest(bookAppointmentSchema), bookAppointment);
// View upcoming schedule
router.get('/my-appointments', protect, authorizeRoles('Patient'), actingFor, requirePermission('viewRecords'), getPatientAppointments);

// --- DOCTOR ROUTES ---
// View patients who booked them
router.get('/doctor-schedule', protect, authorizeRoles('Doctor'), getDoctorAppointments);
// Accept/Complete/Cancel an appointment
router.put('/:id/status', protect, authorizeRoles('Doctor'), validateRequest(updateStatusSchema), updateAppointmentStatus);

export default router;