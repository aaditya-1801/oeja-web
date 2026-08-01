import Appointment from '../models/Appointment.js';
import User from '../models/User.js';
import logger from '../utils/logger.js';

const clientMessage = (err) =>
  process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message;

// @desc    Get system-wide stats for Admin Dashboard
// @route   GET /api/analytics/admin-stats
// @access  Private (Admin only)
export const getAdminStats = async (req, res) => {
  try {
    const totalUsers        = await User.countDocuments();
    const totalAppointments = await Appointment.countDocuments();

    // Aggregate appointments by month for the LineChart
    const monthlyData = await Appointment.aggregate([
      {
        $group: {
          _id:   { $month: "$createdAt" },
          count: { $sum: 1 }
        }
      }
    ]);

    res.json({ totalUsers, totalAppointments, monthlyData });
  } catch (error) {
    logger.error('getAdminStats failed', { adminId: req.user?._id, error });
    res.status(500).json({ message: clientMessage(error) });
  }
};