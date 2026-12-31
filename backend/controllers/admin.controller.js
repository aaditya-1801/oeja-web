import mongoose from 'mongoose';
import { notifyRegistration } from '../services/registrationReview.service.js';
import User from '../models/User.js';
import { syncPartnerFacility } from '../services/partnerFacility.service.js';
import Partner from '../models/Partner.js';
import Doctor from '../models/Doctor.js';
import logger from '../utils/logger.js';
import { withReviewLinks } from '../utils/registrationDocuments.js';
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

    // Private identity documents are only linked here, for the authorized admin, with a short expiry.
    res.json(pendingPartners.map((partner) => withReviewLinks(partner)));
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

    res.json(pendingDoctors.map((doctor) => withReviewLinks(doctor)));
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

    res.json(withReviewLinks(doctor));
  } catch (error) {
    logger.error('getPendingDoctorDetails failed', { doctorId: req.params.doctorId, adminId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};

// Send exactly one decision notification after the profile and sign-in status commit together.
const reviewDoctor = (status) => async (req, res) => {
  const approved = status === 'Approved';
  const reason = req.body?.rejectionReason;
  if (!approved && (typeof reason !== 'string' || !reason.trim())) {
    return res.status(400).json({ message: 'Rejection reason is required' });
  }
  try {
    const result = await mongoose.connection.transaction(async (session) => {
      const doctor = await Doctor.findOneAndUpdate(
        { _id: req.params.doctorId, verificationStatus: { $in: ['Pending', 'Under Review'] } },
        { $set: {
          verificationStatus: status,
          isVerified: approved,
          ...(approved ? { verificationNotes: req.body?.verificationNotes || 'Approved by admin' }
            : { verificationRejectionReason: reason.trim() }),
        } },
        { new: true, session, runValidators: true },
      );
      if (!doctor) return null;
      const user = await User.findOneAndUpdate(
        { _id: doctor.user, role: 'Doctor' }, { $set: { status } }, { new: true, session },
      );
      if (!user) throw new Error('Missing Doctor account');
      return { doctor, user };
    });
    if (!result) return res.status(409).json({ message: 'Doctor application is not pending review.' });
    void notifyRegistration(result.user, status);
    notifyBookingDoctors();
    logger.info('Doctor registration reviewed', { doctorId: req.params.doctorId, adminId: req.user?._id, status });
    return res.json({
      message: approved ? 'Doctor registration approved. The doctor can now sign in.' : 'Doctor registration has been rejected',
      doctor: result.doctor,
    });
  } catch (error) {
    logger.error('Doctor review failed', { doctorId: req.params.doctorId, adminId: req.user?._id, error });
    return res.status(500).json({ message: clientMessage(error) });
  }
};

export const approveDoctor = reviewDoctor('Approved');
export const rejectDoctor = reviewDoctor('Rejected');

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