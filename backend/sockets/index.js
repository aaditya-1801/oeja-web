import { Server } from 'socket.io';
import logger from '../utils/logger.js';

let io;

export const initSocket = (server) => {
  io = new Server(server, {
    cors: {
      origin: "*", // In production, replace with your frontend URL
      methods: ["GET", "POST"]
    }
  });

  // ── Global socket-level error handler ────────────────────────────────────
  // Socket.io server errors (e.g. transport errors, parser errors) are emitted
  // on the Server instance. Without this handler they become unhandled EventEmitter
  // errors that can crash the process.
  io.on('error', (err) => {
    logger.error('Socket.io server error', { error: err });
  });

  io.on('connection', (socket) => {
    logger.info('Socket connected', { socketId: socket.id });

    // Join a private room based on User ID for targeted notifications.
    // We validate the userId to prevent joining rooms with null/undefined/empty
    // values which could cause incorrect message routing.
    socket.on('join', (userId) => {
      if (!userId || typeof userId !== 'string' || !userId.trim()) {
        logger.warn('Socket join attempt with invalid userId — ignoring', {
          socketId: socket.id,
          userId,
        });
        return;
      }
      socket.join(userId);
      logger.debug('User joined private socket room', { socketId: socket.id, userId });
    });

    socket.on('disconnect', (reason) => {
      logger.info('Socket disconnected', { socketId: socket.id, reason });
    });

    // ── Per-socket error handler ────────────────────────────────────────────
    // Errors emitted on an individual socket (e.g. malformed packets) are logged
    // here rather than crashing the server.
    socket.on('error', (err) => {
      logger.error('Socket client error', { socketId: socket.id, error: err });
    });
  });

  return io;
};

export const getIO = () => {
  if (!io) {
    throw new Error("Socket.io not initialized!");
  }
  return io;
};