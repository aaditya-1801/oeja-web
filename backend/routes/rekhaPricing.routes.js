import express from 'express';
import { getAdminRekhaPricing, getRekhaPricingHistory, publishRekhaPricing } from '../controllers/rekhaPricing.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { requirePaymentInfrastructureReady } from '../middleware/paymentReadiness.middleware.js';
import { validateRequest } from '../middleware/validate.middleware.js';
import { pricingHistoryQuerySchema, publishPricingSchema } from '../validations/rekhaPricing.validation.js';

const router = express.Router();
router.use(protect, authorizeRoles('Admin'));
router.use((req, res, next) => req.user?.isActive === false ? res.status(403).json({ message: 'Active Admin account required.' }) : next());
router.use(requirePaymentInfrastructureReady);

router.get('/pricing-config', getAdminRekhaPricing);
router.get('/pricing-config/history', (req, res, next) => {
  const { error, value } = pricingHistoryQuerySchema.validate(req.query, { abortEarly: false, convert: true });
  if (error) return res.status(400).json({ message: 'Validation failed.' });
  req.validatedQuery = value;
  next();
}, getRekhaPricingHistory);
router.post('/pricing-config', validateRequest(publishPricingSchema), publishRekhaPricing);

export default router;
