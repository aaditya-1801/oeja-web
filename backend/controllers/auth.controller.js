import User from '../models/User.js';
import Patient from '../models/Patient.js';
import Doctor from '../models/Doctor.js';
import Partner from '../models/Partner.js';
import generateToken from '../utils/generateToken.js';

// @desc    Register a new user (and their specific role profile)
// @route   POST /api/auth/register
// @access  Public
export const registerUser = async (req, res) => {
  try {
    const { firstName, lastName, email, password, role, phone, ...roleData } = req.body;

    // 1. Check if user already exists
    const userExists = await User.findOne({ email });
    if (userExists) {
      return res.status(400).json({ message: 'User already exists' });
    }

    // 2. Create the base User
    const user = await User.create({
      firstName,
      lastName,
      email,
      password,
      role,
      phone,
    });

    if (!user) {
      return res.status(400).json({ message: 'Invalid user data' });
    }

    // 3. Create the role-specific profile linked to the User
    if (role === 'Patient') {
      await Patient.create({
        user: user._id,
        dateOfBirth: roleData.dateOfBirth,
        gender: roleData.gender,
      });
    } else if (role === 'Doctor') {
      await Doctor.create({
        user: user._id,
        specialization: roleData.specialization || 'General Physician',
        consultationFee: roleData.consultationFee || 0,
      });
    } else if (role === 'Partner') {
      // Capture all Partner-specific details
      await Partner.create({
        user: user._id,
        clinicName: roleData.clinicName || `${firstName}'s Facility`,
        partnerType: roleData.partnerType || 'Hospital',
        licenseNumber: roleData.licenseNumber || 'PENDING'
      });
    }

    // 4. Send success response WITH status
    res.status(201).json({
      _id: user._id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      role: user.role,
      status: user.status, 
      token: generateToken(user._id),
    });
  } catch (error) {
    console.error("Registration Error:", error);
    res.status(500).json({ message: error.message });
  }
};

// @desc    Authenticate user & get token
// @route   POST /api/auth/login
// @access  Public
export const loginUser = async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email });

    if (user && (await user.matchPassword(password))) {
      res.json({
        _id: user._id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        role: user.role,
        status: user.status, 
        token: generateToken(user._id),
      });
    } else {
      res.status(401).json({ message: 'Invalid email or password' });
    }
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};