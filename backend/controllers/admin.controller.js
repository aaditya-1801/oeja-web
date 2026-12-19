import User from '../models/User.js';
import { syncPartnerFacility } from '../services/partnerFacility.service.js';
import Partner from '../models/Partner.js';
import Doctor from '../models/Doctor.js';
import logger from '../utils/logger.js';
import { notifyBookingDoctors } from '../sockets/index.js';

const clientMessage = (err) =>
  process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message;

// @desc    Get all users with 'Pending' status (primarily Partners)
// @route   GET /api/admin/pending-approvals
export const getPendingApprovals = async (req, res) => {
  try {
    // 1. Find all Base Users who are Partners and Pending
    const pendingUsers = await User.find({ role: 'Partner', status: 'Pending' });
    const userIds      = pendingUsers.map(user => user._id);

    // 2. Fetch the rich Partner profiles connected to those pending users
    const pendingPartners = await Partner.find({ user: { $in: userIds } }).populate('user', '-password');

    res.json(pendingPartners);
  } catch (error) {
    logger.error('getPendingApprovals failed', { adminId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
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
    partner.verificationStatus = 'Fully Operational';
    await partner.save();
    await syncPartnerFacility(partner); // creates / enables the matching `hospitals` record

    // 3. Update the Base User status to 'Approved' so they can log in
    const updatedUser = await User.findByIdAndUpdate(
      partner.user,
      { status: 'Approved' },
      { new: true }
    );

    logger.info('Partner approved by admin', { partnerId: req.params.id, adminId: req.user?._id });
    res.json({ message: `Partner ${updatedUser.firstName} approved successfully`, user: updatedUser });
  } catch (error) {
    logger.error('approvePartner failed', { partnerId: req.params.id, adminId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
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

    partner.isVerified = false;
    partner.verificationStatus = 'Rejected';
    await partner.save();
    await syncPartnerFacility(partner);

    // Mark the Base User as Rejected so they are permanently locked out
    const updatedUser = await User.findByIdAndUpdate(
      partner.user,
      { status: 'Rejected' },
      { new: true }
    );

    logger.info('Partner rejected by admin', { partnerId: req.params.id, adminId: req.user?._id });
    res.json({ message: `Partner application rejected`, user: updatedUser });
  } catch (error) {
    logger.error('rejectPartner failed', { partnerId: req.params.id, adminId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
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
    logger.error('getPendingDoctors failed', { adminId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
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
    logger.error('getPendingDoctorDetails failed', { doctorId: req.params.doctorId, adminId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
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
    doctor.isVerified         = true;
    doctor.verificationNotes  = verificationNotes || 'Approved by admin';
    await doctor.save();

    await User.findByIdAndUpdate(
      doctor.user,
      { status: 'Approved' },
      { new: true }
    );

    notifyBookingDoctors();
    logger.info('Doctor approved by admin', { doctorId: req.params.doctorId, adminId: req.user?._id });
    res.json({
      message: `Doctor registered successfully and can now access the dashboard`,
      doctor
    });
  } catch (error) {
    logger.error('approveDoctor failed', { doctorId: req.params.doctorId, adminId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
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

    doctor.verificationStatus           = 'Rejected';
    doctor.verificationRejectionReason  = rejectionReason;
    await doctor.save();

    await User.findByIdAndUpdate(
      doctor.user,
      { status: 'Rejected' },
      { new: true }
    );

    notifyBookingDoctors();
    logger.info('Doctor rejected by admin', { doctorId: req.params.doctorId, adminId: req.user?._id });
    res.json({
      message: `Doctor registration has been rejected`,
      doctor
    });
  } catch (error) {
    logger.error('rejectDoctor failed', { doctorId: req.params.doctorId, adminId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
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
    logger.error('getApprovedDoctors failed', { adminId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};