import LabReport from '../models/LabReport.js';
import Appointment from '../models/Appointment.js';

// @desc    Create a lab report entry
// @route   POST /api/lab-reports
// @access  Private (Doctor/Partner)
export const createLabReport = async (req, res) => {
  try {
    const { patientId, testName, resultSummary, appointmentId } = req.body;

    const report = await LabReport.create({
      patient: patientId,
      doctor: req.user._id,
      appointment: appointmentId,
      testName,
      resultSummary,
      // reportUrl will be added in Phase 5 via Cloudinary
    });

    res.status(201).json(report);
  } catch (error) {
    res.status(500).json({ message: error.message });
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
    res.status(500).json({ message: error.message });
  }
};