import { io } from 'socket.io-client';

const buildSocketBaseUrl = (apiBaseUrl = import.meta.env.VITE_API_URL || '/api') =>
  apiBaseUrl.replace(/\/api\/?$/, '');

export const createEmergencyStatusSocket = (token, userId, apiBaseUrl) => {
  const socket = io(buildSocketBaseUrl(apiBaseUrl), {
    transports: ['websocket', 'polling'],
    tryAllTransports: true,
    auth: { token },
  });

  socket.on('connect', () => {
    socket.emit('join', userId);
  });

  return socket;
};
