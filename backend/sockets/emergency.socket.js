import { getIO } from './index.js';

export const emitEmergencyEventToUser = (userId, eventName, payload) => {
  const io = getIO();
  io.to(userId).emit(eventName, {
    ...payload,
    timestamp: new Date(),
  });
};
