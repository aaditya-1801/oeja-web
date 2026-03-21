import { getIO } from './index.js';

export const sendRealTimeNotification = (userId, message) => {
  const io = getIO();
  // Emit only to the specific user's room
  io.to(userId).emit('notification', {
    message,
    timestamp: new Date()
  });
};