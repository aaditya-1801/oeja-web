import { joinLiveRooms, notifyDirectory, publishChange } from './liveChanges.js';
import { Server } from 'socket.io';
import { attachActorFromToken, isAuthenticationError } from '../src/modules/auth/access.js';
import { assertConversation } from '../services/rekhaChat.service.js';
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
    const strict = socket.handshake.auth?.appLive === true;
    const authError = (expired = false) => Object.assign(new Error('Live session authentication required.'), {
      data: { code: expired ? 'LIVE_SESSION_EXPIRED' : 'LIVE_AUTH_REQUIRED' },
    });
    if (!token) {
      if (strict) return next(authError());
      socket.authenticatedUserId = null;
      socket.authenticatedUserRole = null;
      return next();
    }

    try {
      const actor = await attachActorFromToken(token);
      socket.authenticatedUserId = String(actor.user?._id || actor.guest?._id);
      socket.authenticatedUserRole = actor.user?.role || null;
      if (strict) socket.data.authExpiresAt = actor.expiresAt;
      next();
    } catch (err) {
      if (!isAuthenticationError(err)) return next(err);
      logger.warn('Socket authentication failed', { socketId: socket.id, errorName: err.name });
      if (strict) return next(authError(err.name === 'TokenExpiredError'));
      socket.authenticatedUserId = null;
      socket.authenticatedUserRole = null;
      next();
    }
  });

  io.on('error', (err) => {
    logger.error('Socket.io server error', { error: err });
  });

  io.on('connection', (socket) => {
    const expiresAt = socket.data.authExpiresAt;
    const expiration = expiresAt ? setTimeout(() => socket.disconnect(true), Math.max(0, expiresAt - Date.now())) : undefined;
    expiration?.unref();
    joinLiveRooms(socket);
    if (socket.authenticatedUserId) socket.join(socket.authenticatedUserId);
    logger.info('Socket connected', { socketId: socket.id, authenticated: !!socket.authenticatedUserId });

    // Only a patient browsing appointments needs these invalidations.
    socket.on('watch_booking', (doctorId) => {
      if (socket.authenticatedUserRole !== 'Patient' || typeof doctorId !== 'string') return;
      if (doctorId && !/^[a-f0-9]{24}$/i.test(doctorId)) return;
      socket.join('booking:doctors');
      if (socket.data.slotRoom) socket.leave(socket.data.slotRoom);
      socket.data.slotRoom = doctorId ? 'booking:slots:' + doctorId : null;
      if (socket.data.slotRoom) socket.join(socket.data.slotRoom);
    });

    socket.on('unwatch_booking', (doctorId) => {
      const room = 'booking:slots:' + doctorId;
      if (socket.data.slotRoom === room) {
        socket.leave(room);
        socket.data.slotRoom = null;
      }
    });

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
    socket.on('join_rekha_booking', async (bookingId) => {
      if (!socket.authenticatedUserRole) return;
      try {
        await assertConversation({
          bookingId,
          user: { _id: socket.authenticatedUserId, role: socket.authenticatedUserRole },
        });
        if (socket.connected) socket.join(`rekha:booking:${bookingId}`);
      } catch {
        // A client only receives booking-room updates after participant authorization.
      }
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

    socket.on('disconnect', (reason) => {
      clearTimeout(expiration);
      logger.info('Socket disconnected', { socketId: socket.id, reason });
    });

    socket.on('error', (err) => {
      logger.error('Socket client error', { socketId: socket.id, error: err });
    });
  });

  return io;
};

// Never send patient, appointment or profile data over the booking channel.
export const notifyBookingDoctors = () => {
  notifyDirectory(io);
  io?.to('booking:doctors').emit('booking.doctors-changed');
};
export const notifyBookingSlots = (doctorId) => io?.to('booking:slots:' + doctorId).emit('booking.slots-changed');

// Hard deletes have no post-image in the stream. Route using the authorized pre-delete record.
export const notifyRemoved = (model, row) => {
  if (io) void publishChange(io, model, row, row._id).catch(error =>
    logger.warn('Delete invalidation failed', { errorName: error.name }));
};

export const getIO = () => {
  if (!io) {
    throw new Error('Socket.io not initialized!');
  }
  return io;
};
