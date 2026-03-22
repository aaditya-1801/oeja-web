import User from '../models/User.js';
import Partner from '../models/Partner.js';
import Doctor from '../models/Doctor.js';

// @desc    Get all users with 'Pending' status (primarily Partners)
// @route   GET /api/admin/pending-approvals
export const getPendingApprovals = async (req, res) => {
  try {
    // 1. Find all Base Users who are Partners and Pending
    const pendingUsers = await User.find({ role: 'Partner', status: 'Pending' });
    const userIds = pendingUsers.map(user => user._id);

    // 2. Fetch the rich Partner profiles connected to those pending users
    const pendingPartners = await Partner.find({ user: { $in: userIds } }).populate('user', '-password');
    
    res.json(pendingPartners);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Approve a Partner
// @route   PUT /api/admin/approve-partner/:id
export const approvePartner = async (req, res) => {
  try {
    // 1. Find the specific Partner Profile
    const partner = await Partner.findById(req.params.id);
    if (!partner) {
      return res.status(404).json({ message: 'Partner profile not found' });
    }

    // 2. Mark the partner profile as verified
    partner.isVerified = true;
    await partner.save();

    // 3. Update the Base User status to 'Approved' so they can log in
    const updatedUser = await User.findByIdAndUpdate(
      partner.user,
      { status: 'Approved' },
      { new: true }
    );

    res.json({ message: `Partner ${updatedUser.firstName} approved successfully`, user: updatedUser });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Reject a Partner
// @route   PUT /api/admin/reject-partner/:id
export const rejectPartner = async (req, res) => {
  try {
    const partner = await Partner.findById(req.params.id);
    if (!partner) {
      return res.status(404).json({ message: 'Partner profile not found' });
    }

    // Mark the Base User as Rejected so they are permanently locked out
    const updatedUser = await User.findByIdAndUpdate(
      partner.user,
      { status: 'Rejected' },
      { new: true }
    );

    res.json({ message: `Partner application rejected`, user: updatedUser });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ============================================
// DOCTOR REGISTRATION VERIFICATION ENDPOINTS
// ============================================

// @desc    Get all pending doctor registrations
// @route   GET /api/admin/pending-doctors
// @access  Private (Admin only)
export const getPendingDoctors = async (req, res) => {
  try {
    const pendingDoctors = await Doctor.find({
      verificationStatus: 'Pending'
    }).populate('user', '-password');

    res.json(pendingDoctors);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get single pending doctor registration details
// @route   GET /api/admin/pending-doctors/:doctorId
// @access  Private (Admin only)
export const getPendingDoctorDetails = async (req, res) => {
  try {
    const doctor = await Doctor.findById(req.params.doctorId).populate('user', '-password');

    if (!doctor) {
      return res.status(404).json({ message: 'Doctor not found' });
    }

    res.json(doctor);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Verify (approve) a doctor registration
// @route   PUT /api/admin/approve-doctor/:doctorId
// @access  Private (Admin only)
export const approveDoctor = async (req, res) => {
  try {
    const { verificationNotes } = req.body;

    const doctor = await Doctor.findById(req.params.doctorId);

    if (!doctor) {
      return res.status(404).json({ message: 'Doctor not found' });
    }

    doctor.verificationStatus = 'Approved';
    doctor.isVerified = true;
    doctor.verificationNotes = verificationNotes || 'Approved by admin';
    await doctor.save();

    await User.findByIdAndUpdate(
      doctor.user,
      { status: 'Approved' },
      { new: true }
    );

    res.json({
      message: `Doctor registered successfully and can now access the dashboard`,
      doctor
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Reject a doctor registration
// @route   PUT /api/admin/reject-doctor/:doctorId
// @access  Private (Admin only)
export const rejectDoctor = async (req, res) => {
  try {
    const { rejectionReason } = req.body;

    if (!rejectionReason) {
      return res.status(400).json({ message: 'Rejection reason is required' });
    }

    const doctor = await Doctor.findById(req.params.doctorId);

    if (!doctor) {
      return res.status(404).json({ message: 'Doctor not found' });
    }

    doctor.verificationStatus = 'Rejected';
    doctor.verificationRejectionReason = rejectionReason;
    await doctor.save();

    await User.findByIdAndUpdate(
      doctor.user,
      { status: 'Rejected' },
      { new: true }
    );

    res.json({
      message: `Doctor registration has been rejected`,
      doctor
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get all approved doctors
// @route   GET /api/admin/doctors/approved
// @access  Private (Admin only)
export const getApprovedDoctors = async (req, res) => {
  try {
    const approvedDoctors = await Doctor.find({
      verificationStatus: 'Approved'
    }).populate('user', '-password').select('-registrationDocuments');

    res.json(approvedDoctors);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};