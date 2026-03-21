import Appointment from '../models/Appointment.js';
import User from '../models/User.js';

// @desc    Get system-wide stats for Admin Dashboard
// @route   GET /api/analytics/admin-stats
// @access  Private (Admin only)
export const getAdminStats = async (req, res) => {
  try {
    const totalUsers = await User.countDocuments();
    const totalAppointments = await Appointment.countDocuments();
    
    // Aggregate appointments by month for the LineChart
    const monthlyData = await Appointment.aggregate([
      {
        $group: {
          _id: { $month: "$createdAt" },
          count: { $sum: 1 }
        }
      }
    ]);

    res.json({ totalUsers, totalAppointments, monthlyData });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};