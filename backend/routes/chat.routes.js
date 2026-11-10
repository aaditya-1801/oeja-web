import express from 'express';
import {
  closeChatSession,
  getChatHistory,
  sendChatMessage,
  startChatSession,
} from '../controllers/chat.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';

const router = express.Router();

// Feature flag guard for legacy AI services
router.use((req, res, next) => {
  if (process.env.ENABLE_LEGACY_AI !== 'true') {
    return res.status(403).json({
      message: 'Legacy AI service (Symptom Chat) is disabled. Please use OejaScan at /scan.',
      code: 'LEGACY_AI_DISABLED',
    });
  }
  next();
});

router.post('/start', protect, authorizeRoles('Patient'), startChatSession);
router.post('/:sessionId/message', protect, authorizeRoles('Patient'), sendChatMessage);
router.get('/:sessionId/history', protect, authorizeRoles('Patient'), getChatHistory);
router.put('/:sessionId/close', protect, authorizeRoles('Patient'), closeChatSession);

export default router;
