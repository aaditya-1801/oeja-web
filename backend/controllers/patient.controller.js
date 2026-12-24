import Joi from 'joi';
import Patient from '../models/Patient.js';
import User from '../models/User.js';
import logger from '../utils/logger.js';

const clientMessage = (err) =>
  process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message;


const emergencyPhone = Joi.string().trim().max(24).pattern(/^\+?[\d ()-]+$/).custom((value, helpers) => {
  const digits = value.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15 ? value : helpers.error('string.pattern.base');
}).messages({ 'string.pattern.base': 'Enter a valid emergency contact phone number.' });

const patientHealthEdit = Joi.object({
  medicalHistory: Joi.string().trim().max(1000).allow(''),
  bloodGroup: Joi.string().trim().valid(...Patient.schema.path('bloodGroup').enumValues),
  allergies: Joi.array().max(50).items(Joi.string().trim().max(100)),
  emergencyContact: Joi.object({
    name: Joi.string().trim().max(100).required(),
    relationship: Joi.string().trim().max(60).allow('').default(''),
    phone: emergencyPhone.required(),
  }).allow(null),
});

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
    const { medicalHistory, bloodGroup, allergies, emergencyContact, phone, gender } = req.body ?? {};
    const { value, error } = patientHealthEdit.validate({ medicalHistory, bloodGroup, allergies, emergencyContact }, {
      stripUnknown: true,
    });
    if (error) {
      return res.status(400).json({ message: error.details[0].message });
    }

    // Undefined fields are omitted so a partial update leaves other details in place.
    const fields = Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined));
    const update = {};
    if (fields.emergencyContact === null) {
      delete fields.emergencyContact;
      update.$unset = { emergencyContact: 1 };
    }
    if (Object.keys(fields).length) update.$set = fields;

    const owner = { user: req.user._id };
    const patient = Object.keys(update).length
      ? await Patient.findOneAndUpdate(owner, update, { new: true, runValidators: true })
      : await Patient.findOne(owner);
    if (!patient) {
      return res.status(404).json({ message: 'Patient profile not found' });
    }

    if (phone || gender) {
      const user = await User.findById(req.user._id);
      if (user) {
        if (phone) user.phone = phone;
        if (gender) user.gender = gender;
        await user.save();
      }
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