import Doctor from '../models/Doctor.js';
import Appointment from '../models/Appointment.js';

// @desc    Get logged-in doctor's profile
// @route   GET /api/doctors/profile
// @access  Private (Doctor only)
export const getDoctorProfile = async (req, res) => {
  try {
    const doctor = await Doctor.findOne({ user: req.user._id }).populate(
      'user',
      'firstName lastName email phone role'
    );

    if (!doctor) {
      return res.status(404).json({ message: 'Doctor profile not found' });
    }

    res.json(doctor);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Update doctor's professional profile
// @route   PUT /api/doctors/profile
// @access  Private (Doctor only)
export const updateDoctorProfile = async (req, res) => {
  try {
    const { specialization, consultationFee, hospital, designation, bio } = req.body;

    const doctor = await Doctor.findOne({ user: req.user._id });

    if (!doctor) {
      return res.status(404).json({ message: 'Doctor profile not found' });
    }

    // Update fields if they are provided in the request body
    doctor.specialization = specialization || doctor.specialization;
    doctor.consultationFee = consultationFee || doctor.consultationFee;
    doctor.hospital = hospital || doctor.hospital;
    doctor.designation = designation || doctor.designation;
    doctor.bio = bio || doctor.bio;

    const updatedDoctor = await doctor.save();
    res.json(updatedDoctor);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get all verified doctors for patient booking
// @route   GET /api/doctors
// @access  Private (Patients, Admins, Partners)
export const getAllDoctors = async (req, res) => {
  try {
    const doctors = await Doctor.find().populate(
      'user',
      'firstName lastName email phone'
    );
    
    res.json(doctors);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get unique patients who have booked with this doctor
// @route   GET /api/doctors/my-patients
// @access  Private (Doctor only)
export const getMyPatients = async (req, res) => {
  try {
    const doctor = await Doctor.findOne({ user: req.user._id });
    
    if (!doctor) {
      return res.status(404).json({ message: 'Doctor profile not found' });
    }

    const appointments = await Appointment.find({ doctor: doctor._id })
      .populate({
        path: 'patient',
        populate: { 
          path: 'user', 
          select: 'firstName lastName email phone' 
        }
      });

    const uniquePatientsMap = new Map();

    appointments.forEach((apt) => {
      if (apt.patient && apt.patient._id) {
        const patientId = apt.patient._id.toString();
        if (!uniquePatientsMap.has(patientId)) {
          uniquePatientsMap.set(patientId, apt.patient);
        }
      }
    });

    const patientList = Array.from(uniquePatientsMap.values());

    res.json(patientList);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get logged-in doctor's schedule/availability
// @route   GET /api/doctors/schedule
// @access  Private (Doctor only)
export const getDoctorSchedule = async (req, res) => {
  try {
    const doctor = await Doctor.findOne({ user: req.user._id });
    if (!doctor) {
      return res.status(404).json({ message: 'Doctor profile not found' });
    }
    
    res.json({
      slotDuration: doctor.slotDuration,
      availability: doctor.availability || []
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Update doctor's schedule/availability
// @route   PUT /api/doctors/schedule
// @access  Private (Doctor only)
export const updateDoctorSchedule = async (req, res) => {
  try {
    const { availability, slotDuration } = req.body;

    const doctor = await Doctor.findOne({ user: req.user._id });
    if (!doctor) {
      return res.status(404).json({ message: 'Doctor profile not found' });
    }

    if (availability) doctor.availability = availability;
    if (slotDuration) doctor.slotDuration = slotDuration;

    await doctor.save();

    res.json({ message: 'Schedule updated successfully', doctor });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};