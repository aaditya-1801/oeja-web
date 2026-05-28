import express from 'express';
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
import { emergencyActionRateLimit } from '../middleware/rateLimit.middleware.js';

const router = express.Router();

router.use(protect, authorizeRoles('Volunteer'), emergencyActionRateLimit);

router.get('/profile', getVolunteerProfile);
router.put('/availability', validateRequest(volunteerAvailabilitySchema), updateVolunteerAvailability);
router.put('/preferences', validateRequest(volunteerPreferenceSchema), updateVolunteerPreferences);
router.put('/location', validateRequest(volunteerLocationSchema), updateVolunteerLocation);
router.get('/active-assignment', getVolunteerActiveAssignment);

export default router;
