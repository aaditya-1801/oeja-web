import { Server } from 'socket.io';
import { attachActorFromToken, isAuthenticationError } from '../src/modules/auth/access.js';
import logger from '../utils/logger.js';

let io;

export const initSocket = (server) => {
  io = new Server(server, {
    cors: {
      origin: (origin, callback) => {
        // Allow requests with no origin (server-to-server, mobile apps)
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
      methods: ["GET", "POST"]
    }
  });

  // ── Socket authentication middleware ──────────────────────────────────────
  // Verify JWT during the handshake so only authenticated users can connect.
  // The token is expected as a query parameter: io({ query: { token } })
  // or in the auth object: io({ auth: { token } }).
  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.query?.token;
    if (!token) {
      // Allow unauthenticated connections but mark them — they won't be able to join rooms
      socket.authenticatedUserId = null;
      return next();
    }

    try {
      const actor = await attachActorFromToken(token);
      socket.authenticatedUserId = String(actor.user?._id || actor.guest?._id);
      next();
    } catch (err) {
      if (!isAuthenticationError(err)) return next(err);
      logger.warn('Socket authentication failed', { socketId: socket.id, errorName: err.name });
      // Allow connection but mark as unauthenticated
      socket.authenticatedUserId = null;
      next();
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
    logger.info('Socket connected', { socketId: socket.id, authenticated: !!socket.authenticatedUserId });

    // Join a private room based on User ID for targeted notifications.
    // Only allow authenticated users to join their OWN room.
    socket.on('join', (userId) => {
      if (!userId || typeof userId !== 'string' || !userId.trim()) {
        logger.warn('Socket join attempt with invalid userId — ignoring', {
          socketId: socket.id,
          userId,
        });
        return;
      }

      // Security: only allow the user to join their own room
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
