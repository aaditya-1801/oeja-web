import LabReport from '../models/LabReport.js';
import Appointment from '../models/Appointment.js';
import logger from '../utils/logger.js';

const clientMessage = (err) =>
  process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message;

// @desc    Create a lab report entry
// @route   POST /api/lab-reports
// @access  Private (Doctor/Partner)
export const createLabReport = async (req, res) => {
  try {
    const { patientId, testName, resultSummary, appointmentId } = req.body;

    const report = await LabReport.create({
      patient:       patientId,
      doctor:        req.user._id,
      appointment:   appointmentId,
      testName,
      resultSummary,
      // reportUrl will be added in Phase 5 via Cloudinary
    });

    res.status(201).json(report);
  } catch (error) {
    logger.error('createLabReport failed', { userId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Get all reports for a patient
// @route   GET /api/lab-reports/patient/:patientId
// @access  Private
export const getPatientReports = async (req, res) => {
  try {
    const reports = await LabReport.find({ patient: req.params.patientId })
      .populate('doctor', 'specialization')
      .populate({ path: 'doctor', populate: { path: 'user', select: 'firstName lastName' }})
      .sort({ createdAt: -1 });

    res.json(reports);
  } catch (error) {
    logger.error('getPatientReports failed', { patientId: req.params.patientId, userId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};