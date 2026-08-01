import Patient from '../models/Patient.js';
import User from '../models/User.js';
import logger from '../utils/logger.js';

const clientMessage = (err) =>
  process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message;

// @desc    Get logged-in patient profile
// @route   GET /api/patients/profile
// @access  Private (Patient only)
export const getPatientProfile = async (req, res) => {
  try {
    const patient = await Patient.findOne({ user: req.user._id }).populate(
      'user',
      'firstName lastName email phone gender'
    );

    if (!patient) {
      return res.status(404).json({ message: 'Patient profile not found' });
    }

    res.json(patient);
  } catch (error) {
    logger.error('getPatientProfile failed', { userId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Update patient profile (Medical History, Blood Group, etc.)
// @route   PUT /api/patients/profile
// @access  Private (Patient only)
export const updatePatientProfile = async (req, res) => {
  try {
    const { medicalHistory, bloodGroup, phone, gender } = req.body;

    // 1. Update the Patient-specific fields
    const patient = await Patient.findOne({ user: req.user._id });
    if (!patient) {
      return res.status(404).json({ message: 'Patient profile not found' });
    }

    patient.medicalHistory = medicalHistory || patient.medicalHistory;
    patient.bloodGroup     = bloodGroup     || patient.bloodGroup;
    await patient.save();

    // 2. Update the User-level fields (phone, gender)
    const user = await User.findById(req.user._id);
    if (user) {
      user.phone  = phone  || user.phone;
      user.gender = gender || user.gender;
      await user.save();
    }

    res.json({ message: 'Profile updated successfully', patient });
  } catch (error) {
    logger.error('updatePatientProfile failed', { userId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Get specific patient details for Doctor view
// @route   GET /api/patients/:id
// @access  Private (Doctor/Admin only)
export const getPatientById = async (req, res) => {
  try {
    // We find the patient by ID and bring in the User details (Name, Email, etc.)
    const patient = await Patient.findById(req.params.id).populate(
      'user',
      'firstName lastName email phone gender'
    );

    if (!patient) {
      return res.status(404).json({ message: 'Patient not found' });
    }

    res.json(patient);
  } catch (error) {
    // If the ID format is invalid, MongoDB throws a CastError
    if (error.kind === 'ObjectId') {
      return res.status(404).json({ message: 'Invalid Patient ID format' });
    }
    logger.error('getPatientById failed', { patientId: req.params.id, userId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Get all patients (For Admin use)
// @route   GET /api/patients
// @access  Private (Admin only)
export const getAllPatients = async (req, res) => {
  try {
    const patients = await Patient.find().populate(
      'user',
      'firstName lastName email'
    );
    res.json(patients);
  } catch (error) {
    logger.error('getAllPatients failed', { adminId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};