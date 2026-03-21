import User from '../models/User.js';
import Partner from '../models/Partner.js';

// @desc    Get all users with 'Pending' status (primarily Partners)
// @route   GET /api/admin/pending-approvals
export const getPendingApprovals = async (req, res) => {
  try {
    // Find users who are Partners and are still Pending
    const pendingPartners = await User.find({ 
      role: 'Partner', 
      status: 'Pending' 
    }).select('-password');
    
    res.json(pendingPartners);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Approve a Partner
// @route   PUT /api/admin/approve-partner/:id
export const approvePartner = async (req, res) => {
  try {
    // FIX: Use findByIdAndUpdate to directly update the database. 
    // This safely bypasses the password-hashing middleware!
    const updatedUser = await User.findByIdAndUpdate(
      req.params.id,
      { status: 'Approved' },
      { new: true } // Returns the updated document
    );

    if (!updatedUser) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Logic for sending an email notification would go here

    res.json({ message: `Partner ${updatedUser.firstName} approved successfully`, user: updatedUser });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};