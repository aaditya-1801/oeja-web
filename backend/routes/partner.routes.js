import express from 'express';
import { 
  getPartnerProfile,
  getPartnerStats,
  addDoctorToPartner, 
  updatePartnerProfile 
} from '../controllers/partner.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import pharmacyRoutes from './pharmacy.routes.js';
import labBookingRoutes from './labBooking.routes.js';

const router = express.Router();

// All routes require the user to be logged in and have the Partner role
router.use(protect);
router.use(authorizeRoles('Partner'));

router.get('/profile', getPartnerProfile);
router.get('/stats', getPartnerStats);
router.post('/doctors', addDoctorToPartner);
router.put('/profile', updatePartnerProfile); // Renamed to handle full profile/facility updates
router.use('/pharmacy', pharmacyRoutes);
router.use('/lab', labBookingRoutes);

export default router;
