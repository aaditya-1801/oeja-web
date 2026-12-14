import { Server } from 'socket.io';
import { attachActorFromToken, isAuthenticationError } from '../src/modules/auth/access.js';
import { assertChatParticipant } from '../services/rekhaChat.service.js';
import { dispatchRekhaNotification } from '../services/rekhaNotification.service.js';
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

    // ── Oeja Rekha In-Chat Internet Voice Call (WebRTC Signaling) ───────────
    const verifyCallSocketAccess = async (bookingId) => {
      if (!socket.authenticatedUserId || !bookingId || !/^[a-f\d]{24}$/i.test(String(bookingId))) return null;
      try {
        return await assertChatParticipant({
          bookingId,
          user: { _id: socket.authenticatedUserId, role: socket.authenticatedUserRole },
        });
      } catch {
        return null;
      }
    };

    socket.on('rekha:call:initiate', async (payload = {}) => {
      const access = await verifyCallSocketAccess(payload.bookingId);
      if (!access) return;
      const { booking, role } = access;
      const helperUserId = booking.helper?.user ? String(booking.helper.user) : null;
      const targetUserId = role === 'Helper' ? String(booking.bookedBy) : helperUserId;
      const callPayload = {
        bookingId: String(booking._id),
        callId: String(payload.callId || ''),
        callerUserId: String(socket.authenticatedUserId),
        callerRole: role,
        callerName: String(payload.callerName || role).slice(0, 120),
        offer: payload.offer || null,
        consentNotice: 'This Oeja Rekha internet call is recorded and AES-256-GCM encrypted for safety & audit.',
        initiatedAt: new Date().toISOString(),
      };
      socket.to(`rekha:booking:${booking._id}`).emit('rekha:call:incoming', callPayload);
      if (targetUserId && targetUserId !== String(socket.authenticatedUserId)) {
        io.to(targetUserId).emit('rekha:call:incoming', callPayload);
        dispatchRekhaNotification({
          recipients: [targetUserId],
          type: 'RekhaCall',
          title: `Incoming Voice Call from ${callPayload.callerName}`,
          message: `${callPayload.callerName} is calling you on Oeja Rekha regarding ${booking.hospitalName || 'your booking'}. Open chat to answer.`,
          bookingId: booking._id,
          actionUrl: role === 'Helper' ? `/patient/rekha/bookings/${booking._id}` : '/helper/dashboard',
          priority: 'critical',
          meta: { bookingId: String(booking._id), callId: callPayload.callId, incomingCall: true },
        }).catch(() => {});
      }
    });

    socket.on('rekha:call:accept', async (payload = {}) => {
      const access = await verifyCallSocketAccess(payload.bookingId);
      if (!access) return;
      const { booking } = access;
      const acceptedPayload = {
        bookingId: String(booking._id),
        callId: String(payload.callId || ''),
        answer: payload.answer || null,
        calleeUserId: String(socket.authenticatedUserId),
        calleeConsentedAt: payload.calleeConsentedAt || new Date().toISOString(),
      };
      socket.to(`rekha:booking:${booking._id}`).emit('rekha:call:accepted', acceptedPayload);
      if (payload.callerUserId) io.to(String(payload.callerUserId)).emit('rekha:call:accepted', acceptedPayload);
    });

    socket.on('rekha:call:reject', async (payload = {}) => {
      const access = await verifyCallSocketAccess(payload.bookingId);
      if (!access) return;
      const { booking } = access;
      const rejectedPayload = {
        bookingId: String(booking._id),
        callId: String(payload.callId || ''),
        reason: String(payload.reason || 'declined').slice(0, 120),
        byUserId: String(socket.authenticatedUserId),
      };
      socket.to(`rekha:booking:${booking._id}`).emit('rekha:call:rejected', rejectedPayload);
      if (payload.callerUserId) io.to(String(payload.callerUserId)).emit('rekha:call:rejected', rejectedPayload);
    });

    socket.on('rekha:call:ice', async (payload = {}) => {
      const access = await verifyCallSocketAccess(payload.bookingId);
      if (!access) return;
      socket.to(`rekha:booking:${access.booking._id}`).emit('rekha:call:ice', {
        bookingId: String(access.booking._id),
        callId: String(payload.callId || ''),
        candidate: payload.candidate || null,
        fromUserId: String(socket.authenticatedUserId),
      });
    });

    socket.on('rekha:call:end', async (payload = {}) => {
      const access = await verifyCallSocketAccess(payload.bookingId);
      if (!access) return;
      const { booking } = access;
      const endedPayload = {
        bookingId: String(booking._id),
        callId: String(payload.callId || ''),
        durationSeconds: Number(payload.durationSeconds) || 0,
        reason: String(payload.reason || 'hangup').slice(0, 120),
        endedBy: String(socket.authenticatedUserId),
      };
      socket.to(`rekha:booking:${booking._id}`).emit('rekha:call:ended', endedPayload);
      const helperUserId = booking.helper?.user ? String(booking.helper.user) : null;
      for (const uid of [String(booking.bookedBy), helperUserId].filter(Boolean)) {
        if (uid !== String(socket.authenticatedUserId)) io.to(uid).emit('rekha:call:ended', endedPayload);
      }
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
