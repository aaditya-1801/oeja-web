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
    let patient = await Patient.findOne({ user: req.user._id }).populate(
      'user',
      'firstName lastName email phone gender'
    );

    if (!patient) {
      patient = await Patient.findOneAndUpdate(
        { user: req.user._id },
        { $setOnInsert: { user: req.user._id } },
        { new: true, upsert: true, setDefaultsOnInsert: true }
      ).populate('user', 'firstName lastName email phone gender');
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

    // 1. Find or create the Patient-specific record so first-time saves succeed
    let patient = await Patient.findOne({ user: req.user._id });
    if (!patient) {
      patient = new Patient({ user: req.user._id });
    }

    if (medicalHistory !== undefined) {
      patient.medicalHistory = String(medicalHistory).trim();
    }
    if (bloodGroup !== undefined) {
      patient.bloodGroup = bloodGroup;
    }

    // 2. Update the User-level fields (phone, gender)
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ message: 'User account not found' });
    }

    if (phone !== undefined) {
      const trimmedPhone = String(phone).trim();
      if (trimmedPhone) {
        user.phone = trimmedPhone;
      } else if (!user.phone) {
        return res.status(400).json({ message: 'Contact number is required.' });
      }
    }
    if (gender !== undefined) {
      user.gender = gender;
    }

    await user.save();
    await patient.save();
    await patient.populate('user', 'firstName lastName email phone gender');

    res.json({ message: 'Profile updated successfully', patient });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ message: 'This phone number is already associated with another account.' });
    }
    if (error?.name === 'ValidationError') {
      return res.status(400).json({ message: error.message });
    }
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