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

router.post('/start', protect, authorizeRoles('Patient'), startChatSession);
router.post('/:sessionId/message', protect, authorizeRoles('Patient'), sendChatMessage);
router.get('/:sessionId/history', protect, authorizeRoles('Patient'), getChatHistory);
router.put('/:sessionId/close', protect, authorizeRoles('Patient'), closeChatSession);

export default router;
