import express from 'express';
import rateLimit from 'express-rate-limit';
import {
  getVolunteerProfile,
  getVolunteerActiveAssignment,
  updateVolunteerAvailability,
  updateVolunteerLocation,
  updateVolunteerPreferences,
} from '../controllers/volunteer.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { validateRequest } from '../middleware/validate.middleware.js';
import {
  volunteerAvailabilitySchema,
  volunteerLocationSchema,
  volunteerPreferenceSchema,
} from '../validations/emergency.validation.js';
const router = express.Router();

router.use(protect, authorizeRoles('Volunteer'), rateLimit({
  windowMs: 60_000,
  limit: 30,
  keyGenerator: (req) => String(req.user._id),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many volunteer dashboard requests. Please wait and retry.' },
}));

router.get('/profile', getVolunteerProfile);
router.put('/availability', validateRequest(volunteerAvailabilitySchema), updateVolunteerAvailability);
router.put('/preferences', validateRequest(volunteerPreferenceSchema), updateVolunteerPreferences);
router.put('/location', validateRequest(volunteerLocationSchema), updateVolunteerLocation);
router.get('/active-assignment', getVolunteerActiveAssignment);

export default router;
