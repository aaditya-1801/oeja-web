import { getIO } from './index.js';
import logger from '../utils/logger.js';

/**
 * Emits a real-time notification to a specific user's private socket room.
 *
 * Wraps getIO() in a try-catch so that notification failures during the window
 * between server startup and full Socket.io initialisation do not throw
 * unhandled errors that crash in-flight request handlers.
 */
export const sendRealTimeNotification = (userId, message) => {
  try {
    const io = getIO();
    // Emit only to the specific user's room
    io.to(userId).emit('notification', {
      message,
      timestamp: new Date()
    });
  } catch (err) {
    // Socket.io may not be initialised yet during early startup or in test environments.
    // Log as a warning (not an error) since the notification is non-fatal — the
    // database record is already saved and the user can fetch it on next poll.
    logger.warn('Failed to emit real-time notification — Socket.io may not be ready', {
      userId,
      error: err,
    });
  }
};