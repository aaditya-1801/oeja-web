import { Server } from 'socket.io';
import { attachActorFromToken, isAuthenticationError } from '../src/modules/auth/access.js';
import logger from '../utils/logger.js';

let io;

export const initSocket = (server) => {
  io = new Server(server, {
    cors: {
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);

        if (process.env.NODE_ENV !== 'production') {
          const isLocalhost = origin.startsWith('http://localhost') || origin.startsWith('http://127.0.0.1');
          const isTunnel = origin.endsWith('.trycloudflare.com');
          if (isLocalhost || isTunnel) return callback(null, true);
        } else {
          const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
            .split(',')
            .map(o => o.trim())
            .filter(Boolean);
          if (allowedOrigins.includes(origin)) return callback(null, true);
        }

        callback(new Error('Socket.io CORS not allowed for this origin'));
      },
      methods: ['GET', 'POST'],
    },
  });

  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.query?.token;
    if (!token) {
      socket.authenticatedUserId = null;
      socket.authenticatedUserRole = null;
      return next();
    }

    try {
      const actor = await attachActorFromToken(token);
      socket.authenticatedUserId = String(actor.user?._id || actor.guest?._id);
      socket.authenticatedUserRole = actor.user?.role || null;
      next();
    } catch (err) {
      if (!isAuthenticationError(err)) return next(err);
      logger.warn('Socket authentication failed', { socketId: socket.id, errorName: err.name });
      socket.authenticatedUserId = null;
      socket.authenticatedUserRole = null;
      next();
    }
  });

  io.on('error', (err) => {
    logger.error('Socket.io server error', { error: err });
  });

  io.on('connection', (socket) => {
    logger.info('Socket connected', { socketId: socket.id, authenticated: !!socket.authenticatedUserId });

    socket.on('join', (userId) => {
      if (!userId || typeof userId !== 'string' || !userId.trim()) {
        logger.warn('Socket join attempt with invalid userId — ignoring', { socketId: socket.id, userId });
        return;
      }

      if (!socket.authenticatedUserId || socket.authenticatedUserId !== userId) {
        logger.warn('Socket join denied — userId mismatch', {
          socketId: socket.id,
          requestedRoom: userId,
          authenticatedAs: socket.authenticatedUserId || 'unauthenticated',
        });
        return;
      }

      socket.join(userId);
      logger.debug('User joined private socket room', { socketId: socket.id, userId });
    });

    // ── Oeja Rekha Live Booking Room (Booker, Assigned Worker, Ops) ─────────
    socket.on('join_rekha_booking', (bookingId) => {
      if (!socket.authenticatedUserId || !bookingId || !/^[a-f\d]{24}$/i.test(String(bookingId))) return;
      socket.join(`rekha:booking:${bookingId}`);
      logger.debug('Joined Rekha booking room', { socketId: socket.id, bookingId, userId: socket.authenticatedUserId });
    });

    socket.on('leave_rekha_booking', (bookingId) => {
      if (!bookingId) return;
      socket.leave(`rekha:booking:${bookingId}`);
    });

    // ── Oeja Rekha Ops & Safety Live Desk Room (Admin Only) ─────────────────
    socket.on('join_ops_rekha', () => {
      if (!socket.authenticatedUserId || socket.authenticatedUserRole !== 'Admin') return;
      socket.join('ops:rekha');
      logger.debug('Admin joined Ops Rekha live desk', { socketId: socket.id, userId: socket.authenticatedUserId });
    });

    // ── Oeja Rekha Broadcast Pool Room (Approved Online Helpers) ────────────
    socket.on('join_rekha_helpers', () => {
      if (!socket.authenticatedUserId || socket.authenticatedUserRole !== 'Helper') return;
      socket.join('helpers:rekha');
      logger.debug('Helper joined Rekha broadcast job pool', { socketId: socket.id, userId: socket.authenticatedUserId });
    });

    socket.on('disconnect', (reason) => {
      logger.info('Socket disconnected', { socketId: socket.id, reason });
    });

    socket.on('error', (err) => {
      logger.error('Socket client error', { socketId: socket.id, error: err });
    });
  });

  return io;
};

export const getIO = () => {
  if (!io) {
    throw new Error('Socket.io not initialized!');
  }
  return io;
};
