import express from 'express';
import { abdmCallbackRateLimit } from '../middleware/rateLimit.middleware.js';
import { receiveAbdmCallback, abdmCallbackHealth } from '../controllers/abdmCallback.controller.js';
import abdmConfig from '../config/abdm.js';

// mounted at /abdm in server.js, BEFORE express.json(), so we keep the exact raw bytes.
const router = express.Router();

router.get('/health', abdmCallbackHealth);
router.use(abdmCallbackRateLimit);
router.use(express.raw({ type: () => true, limit: abdmConfig.callbackBodyLimit }));
router.post('*', receiveAbdmCallback);
router.put('*', receiveAbdmCallback);
router.patch('*', receiveAbdmCallback);

export default router;
