import express from 'express';
import {
  createEmergencyRequest,
  getEmergencyStatus,
  respondToEmergency,
  stopEmergencyRequest,
} from '../controllers/emergency.controller.js';
import { protect, protectOptional } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { validateRequest } from '../middleware/validate.middleware.js';
import {
  createEmergencySchema,
  volunteerRespondSchema,
} from '../validations/emergency.validation.js';
import {
  emergencyActionRateLimit,
  emergencyTriggerRateLimit,
} from '../middleware/rateLimit.middleware.js';

const router = express.Router();

router.post('/', protectOptional, emergencyTriggerRateLimit, validateRequest(createEmergencySchema), createEmergencyRequest);
router.get('/:id/status', protectOptional, emergencyActionRateLimit, getEmergencyStatus);
router.put('/:id/stop', protectOptional, emergencyActionRateLimit, stopEmergencyRequest);
router.post('/:id/respond', protect, authorizeRoles('Volunteer'), emergencyActionRateLimit, validateRequest(volunteerRespondSchema), respondToEmergency);

export default router;
