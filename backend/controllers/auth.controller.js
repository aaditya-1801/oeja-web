import User from '../models/User.js';
import Patient from '../models/Patient.js';
import Doctor from '../models/Doctor.js';
import { syncPartnerFacility } from '../services/partnerFacility.service.js';
import Partner from '../models/Partner.js';
import Volunteer from '../models/Volunteer.js';
import generateToken, { generateRefreshToken } from '../utils/generateToken.js';
import { doctorRegistrationValidation } from '../validations/doctor.validation.js';
import { validatePartnerRegistration } from '../validations/partner.validation.js';
import logger from '../utils/logger.js';
import { STAFF_ROLES } from '../src/modules/auth/crypto.js';

// Helper: returns a safe error message for the client.
// In production we never expose raw error messages which can leak schema/query details.
const clientMessage = (err) =>
  process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message;

// @desc    Register a new user (and their specific role profile)
// @route   POST /api/auth/register
// @access  Public
export const registerUser = async (req, res) => {
  try {
    const { firstName, lastName, email, password, role, phone, ...roleData } = req.body;
    const normalizedEmail = email ? email.toLowerCase().trim() : '';

    const userExists = await User.findOne({ email: normalizedEmail });
    if (userExists) {
      return res.status(400).json({ message: 'User already exists' });
    }

    const user = await User.create({
      firstName, lastName, email: normalizedEmail, password, role, phone,
    });

    if (!user) {
      return res.status(400).json({ message: 'Invalid user data' });
    }

    if (role === 'Patient') {
      await Patient.create({
        user: user._id,
        dateOfBirth: roleData.dateOfBirth,
        gender: roleData.gender,
      });
    }

    if (role === 'Volunteer') {
      await Volunteer.create({
        user: user._id,
        contact: {
          phone: phone || '',
          email,
        },
        skillTags: Array.isArray(roleData.skillTags) ? roleData.skillTags : [],
      });
    }

    res.status(201).json({
      _id: user._id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      role: user.role,
      status: user.status,
      ...(STAFF_ROLES.has(user.role) ? { requiresStaffLogin: true } : {
        token: generateToken(user._id), refreshToken: generateRefreshToken(user._id),
      }),
    });
  } catch (error) {
    if (error?.code === 11000) {
      const field = Object.keys(error.keyPattern || {})[0];
      const isPhone = field === 'phone' || field === 'authPhone';
      logger.warn('User registration conflict', { field });
      return res.status(409).json({
        message: isPhone ? 'An account with this phone number already exists' : 'User already exists',
      });
    }
    logger.error('User registration failed', { email: req.body?.email, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Authenticate user & get token
// @route   POST /api/auth/login
// @access  Public
export const loginUser = async (req, res) => {
  try {
    const { email, password } = req.body;
    const normalizedEmail = email ? email.toLowerCase().trim() : '';
    const user = await User.findOne({ email: normalizedEmail });

    if (user && (await user.matchPassword(password))) {
      if (STAFF_ROLES.has(user.role)) {
        return res.status(403).json({ code: 'STAFF_2FA_REQUIRED', message: 'Use /api/auth/phone/staff/login to complete two-factor authentication' });
      }
      if (!user.isActive) return res.status(401).json({ message: 'Invalid email or password' });
      if (user.status === 'Rejected') {
        return res.status(403).json({ message: 'Account rejected. Contact support.' });
      }
      if (user.status === 'Pending') {
        return res.status(403).json({ message: 'Account pending approval.' });
      }
      res.json({
        _id: user._id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        role: user.role,
        status: user.status,
        token: generateToken(user._id),
        refreshToken: generateRefreshToken(user._id),
      });
    } else {
      // Log failed login attempts at warn level for security monitoring.
      logger.warn('Failed login attempt', { email: normalizedEmail });
      res.status(401).json({ message: 'Invalid email or password' });
    }
  } catch (error) {
    logger.error('Login error', { email: req.body?.email, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Register a new doctor with documents
// @route   POST /api/auth/register-doctor
// @access  Public
export const registerDoctor = async (req, res) => {
  try {
    const formData = { ...req.body };

    if (formData.qualifications && typeof formData.qualifications === 'string') {
      try {
        const parsed = JSON.parse(formData.qualifications);
        formData.qualifications = parsed.map(q => ({
          ...q, yearCompleted: typeof q.yearCompleted === 'string' ? parseInt(q.yearCompleted, 10) : q.yearCompleted
        }));
      } catch (e) {
        return res.status(400).json({ message: 'Invalid qualifications format', error: e.message });
      }
    }

    if (formData.availability && typeof formData.availability === 'string') {
      try {
        const parsed = JSON.parse(formData.availability);
        formData.availability = parsed.map(slot => {
          if (!slot.isAvailable) return { day: slot.day, isAvailable: false, startTime: slot.startTime || '09:00', endTime: slot.endTime || '17:00' };
          return slot;
        });
      } catch (e) {
        return res.status(400).json({ message: 'Invalid availability format', error: e.message });
      }
    } else if (!formData.availability) {
      formData.availability = generateDefaultAvailability();
    }

    if (formData.experienceYears !== undefined && formData.experienceYears !== '') {
      const parsed = parseInt(formData.experienceYears, 10);
      if (isNaN(parsed)) return res.status(400).json({ message: 'Experience years must be a valid number' });
      formData.experienceYears = parsed;
    }

    if (formData.consultationFee !== undefined && formData.consultationFee !== '') {
      const parsed = parseFloat(formData.consultationFee);
      if (isNaN(parsed)) return res.status(400).json({ message: 'Consultation fee must be a valid number' });
      formData.consultationFee = parsed;
    }

    const { error, value } = doctorRegistrationValidation(formData);

    if (error) {
      const errorMessages = error.details.map(detail => ({ field: detail.path.join('.'), message: detail.message }));
      return res.status(400).json({ message: 'Validation failed', errors: errorMessages });
    }

    const {
      firstName, lastName, email, password, phone, specialization, medicalRegistrationNumber, qualifications,
      experienceYears, clinicName, clinicAddress, consultationFee, availability
    } = value;

    const userExists = await User.findOne({ email });
    if (userExists) return res.status(400).json({ message: 'Email already registered' });

    const doctorExists = await Doctor.findOne({ medicalRegistrationNumber });
    if (doctorExists) return res.status(400).json({ message: 'Medical Registration Number already registered' });

    if (!req.files || !req.files.medicalLicense || !req.files.degreeCertificate || !req.files.governmentIdProof) {
      return res.status(400).json({ message: 'All three documents are required' });
    }

    const getFileUrl = (fileObj) => fileObj.path || fileObj.url || fileObj.filename;
    const medicalLicenseUrl     = getFileUrl(req.files.medicalLicense[0]);
    const degreeCertificateUrl  = getFileUrl(req.files.degreeCertificate[0]);
    const governmentIdProofUrl  = getFileUrl(req.files.governmentIdProof[0]);

    if (!medicalLicenseUrl || !degreeCertificateUrl || !governmentIdProofUrl) {
      return res.status(400).json({ message: 'File upload failed. Unable to retrieve file URLs.' });
    }

    const user = await User.create({ firstName, lastName, email, password, phone, role: 'Doctor' });
    if (!user) return res.status(400).json({ message: 'Invalid user data' });

    const doctor = await Doctor.create({
      user: user._id, specialization, medicalRegistrationNumber, qualifications, experienceYears, clinicName, clinicAddress, consultationFee,
      consultationModes: value.consultationMode === 'Both' ? ['Online', 'Offline'] : [value.consultationMode],
      ...(value.consultationMode !== 'Online' && {
        clinicLatitude: value.clinicLatitude,
        clinicLongitude: value.clinicLongitude,
      }),
      availability: availability || generateDefaultAvailability(),
      registrationDocuments: {
        medicalLicense:       { url: medicalLicenseUrl,    uploadedAt: new Date() },
        degreeCertificate:    { url: degreeCertificateUrl, uploadedAt: new Date() },
        governmentIdProof:    { url: governmentIdProofUrl, uploadedAt: new Date() }
      },
      verificationStatus: 'Pending'
    });

    if (!doctor) {
      await User.findByIdAndDelete(user._id);
      return res.status(400).json({ message: 'Failed to create doctor profile' });
    }

    res.status(201).json({
      message: 'Doctor registration submitted successfully.',
      _id: user._id, firstName: user.firstName, lastName: user.lastName, email: user.email, role: user.role, status: user.status, verificationStatus: doctor.verificationStatus, requiresStaffLogin: true,
    });
  } catch (error) {
    logger.error('Doctor registration failed', { email: req.body?.email, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// @desc    Register a new partner with documents
// @route   POST /api/auth/register-partner
// @access  Public
export const registerPartner = async (req, res) => {
  let createdUserId = null;
  try {
    const { value: formData, errors } = validatePartnerRegistration(req.body);
    if (errors) {
      return res.status(400).json({ message: errors[0].message, errors });
    }

    // 1. Verify that files were actually uploaded
    if (!req.files || !req.files.governmentIdProof || !req.files.medicalRegistrationCert) {
      return res.status(400).json({
        message: 'Both Government ID and Registration Certificates are required'
      });
    }

    const getFileUrl = (fileObj) => fileObj.path || fileObj.url || fileObj.filename;
    const govIdUrl     = getFileUrl(req.files.governmentIdProof[0]);
    const medicalCertUrl = getFileUrl(req.files.medicalRegistrationCert[0]);

    if (!govIdUrl || !medicalCertUrl) {
      return res.status(400).json({ message: 'File upload failed.' });
    }

    // 2. Split the contact's full name into first and last name for the Base User Model
    const nameParts  = formData.contactFullName.split(/\s+/);
    const firstName  = nameParts[0];
    // The User model requires a last name; single-word names get a placeholder.
    const lastName   = nameParts.length > 1 ? nameParts.slice(1).join(' ') : '.';

    // 3. Reject duplicates up front (the unique indexes are the final guard, see the 11000 handler below)
    if (await User.findOne({ email: formData.contactEmail })) {
      return res.status(409).json({ message: 'Email is already registered' });
    }
    if (await User.findOne({ phone: formData.contactPhone })) {
      return res.status(409).json({ message: 'An account with this phone number already exists' });
    }

    // 4. Create the Base User
    const user = await User.create({
      firstName,
      lastName,
      email:    formData.contactEmail,
      password: formData.password,
      phone:    formData.contactPhone,
      role:     'Partner'
    });
    createdUserId = user._id;

    // 5. Create the Partner Profile linking to the Base User
    const partner = await Partner.create({
      user:             user._id,
      contactRole:      formData.contactRole,
      clinicName:       formData.orgName,
      partnerType:      formData.partnerType,
      licenseNumber:    formData.registrationNumber,
      establishmentYear: typeof formData.establishmentYear === 'number' ? formData.establishmentYear : null,
      description:      formData.description,
      officialPhone:    formData.officialPhone,
      officialEmail:    formData.officialEmail,
      address: {
        street:   formData.address,
        city:     formData.city,
        state:    formData.state,
        zipCode:  formData.pincode,
        landmark: formData.landmark
      },
      registrationDocuments: {
        governmentIdProof:     { url: govIdUrl,        uploadedAt: new Date() },
        medicalRegistrationCert: { url: medicalCertUrl, uploadedAt: new Date() },
        drugLicenseNumber:     formData.drugLicenseNumber
      }
    });
    createdUserId = null; // both records exist; nothing to roll back
    await syncPartnerFacility(partner); // every partner type also gets a record in `hospitals`

    // 6. Return Success
    res.status(201).json({
      message: 'Partner application submitted successfully. Awaiting admin verification.',
      _id:    user._id,
      firstName: user.firstName,
      lastName:  user.lastName,
      email:     user.email,
      role:      user.role,
      status:    user.status,
      requiresStaffLogin: true,
    });

  } catch (error) {
    // Never leave a login behind without its partner profile: a retry would then fail with "Email is already registered".
    if (createdUserId) {
      try {
        await User.findByIdAndDelete(createdUserId);
      } catch (rollbackError) {
        logger.error('Partner registration rollback failed', { userId: createdUserId, error: rollbackError });
      }
    }
    if (error?.code === 11000) {
      const field = Object.keys(error.keyPattern || {})[0];
      const isPhone = field === 'phone' || field === 'authPhone';
      logger.warn('Partner registration conflict', { field });
      return res.status(409).json({
        message: isPhone ? 'An account with this phone number already exists' : 'Email is already registered',
      });
    }
    if (error?.name === 'ValidationError') {
      logger.warn('Partner registration rejected by model validation', { fields: Object.keys(error.errors || {}) });
      return res.status(400).json({ message: 'Some registration details are invalid. Please check the form and try again.' });
    }
    logger.error('Partner registration failed', { error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

const generateDefaultAvailability = () => {
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  return days.map(day => ({
    day, isAvailable: false, startTime: '09:00', endTime: '17:00'
  }));
};
