import { getIO } from './index.js';
import logger from '../utils/logger.js';

/**
 * Emits an emergency status event to a specific user's private socket room.
 *
 * Wraps getIO() in a try-catch so that Socket.io not being initialised
 * (e.g. during server startup) does not throw an unhandled error.
 */
export const emitEmergencyEventToUser = (userId, eventName, payload) => {
  try {
    const io = getIO();
    io.to(userId).emit(eventName, {
      ...payload,
      timestamp: new Date(),
    });
  } catch (err) {
    logger.warn('Failed to emit emergency socket event — Socket.io may not be ready', {
      userId,
      eventName,
      error: err,
    });
  }
};
