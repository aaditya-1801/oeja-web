import Prescription from '../models/Prescription.js';
import Appointment from '../models/Appointment.js';
import Doctor from '../models/Doctor.js';
import logger from '../utils/logger.js';

const clientMessage = (err) =>
  process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message;

// @desc    Create a new prescription for an appointment
// @route   POST /api/prescriptions
// @access  Private (Doctor only)
export const createPrescription = async (req, res) => {
  try {
    const { appointmentId, medicines, diagnosis, advice, followUpDate } = req.body;

    // 1. Verify the appointment exists
    const appointment = await Appointment.findById(appointmentId);
    if (!appointment) {
      return res.status(404).json({ message: 'Appointment not found' });
    }

    // 2. Security Check: Is the logged-in doctor the one assigned to this appointment?
    // NOTE: doctor lookup CAN return null if the logged-in user has no Doctor profile.
    // Without this explicit null check, accessing doctor._id below would throw an
    // unhandled "Cannot read properties of null" TypeError.
    const doctor = await Doctor.findOne({ user: req.user._id });
    if (!doctor) {
      return res.status(404).json({ message: 'Doctor profile not found' });
    }

    if (appointment.doctor.toString() !== doctor._id.toString()) {
      return res.status(403).json({ message: 'Unauthorized: You are not the assigned doctor for this visit' });
    }

    // 3. Status Check: Only allow prescriptions for Confirmed appointments
    if (appointment.status === 'Pending' || appointment.status === 'Cancelled') {
      return res.status(400).json({ message: 'Cannot prescribe for a pending or cancelled appointment' });
    }

    // 4. Create the Prescription
    const prescription = await Prescription.create({
      appointment: appointmentId,
      patient:     appointment.patient,
      doctor:      doctor._id,
      medicines,
      diagnosis,
      advice,
      followUpDate,
    });

    // 5. Automatically mark the appointment as 'Completed'
    appointment.status = 'Completed';
    await appointment.save();

    res.status(201).json(prescription);
  } catch (error) {
    logger.error('createPrescription failed', { userId: req.user?._id, appointmentId: req.body?.appointmentId, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Get prescriptions for a patient (History)
// @route   GET /api/prescriptions/my-history
// @access  Private (Patient/Doctor/Admin)
export const getPatientPrescriptions = async (req, res) => {
  try {
    // Logic to find prescriptions based on user role (Patient sees theirs, Doctor sees their patients)
    // For now, let's fetch based on the logged-in patient
    const prescriptions = await Prescription.find({ patient: req.user.role === 'Patient' ? req.user._id : req.body.patientId })
      .populate('doctor', 'specialization')
      .populate({ path: 'doctor', populate: { path: 'user', select: 'firstName lastName' }})
      .sort({ createdAt: -1 });

    res.json(prescriptions);
  } catch (error) {
    logger.error('getPatientPrescriptions failed', { userId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};