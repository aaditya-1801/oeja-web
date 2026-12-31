import express from 'express';
import dotenv from 'dotenv';
import cors from 'cors';
import morgan from 'morgan';
import { acceptRequestId, safeLogPath } from './utils/requestLogPath.js';
import helmet from 'helmet';
import crypto from 'crypto';
import http from 'http'; // Required for Socket.io
import connectDB from './config/db.js';
import { startPrivateObjectCleanupWorker } from './services/privateObjectCleanup.service.js';
import { startAppointmentReminderWorker } from './services/appointmentReminder.service.js';
import { startRekhaBookingExpiryWorker } from './services/rekhaBookingExpiry.service.js';
import { startHospitalAuditOutboxWorker } from './services/rekhaAdminAuditOutbox.service.js';
import { startRekhaWebhookWorker } from './services/rekhaPayment.service.js';
import { startRekhaAssignmentOfferWorker } from './services/rekhaAssignmentOffer.service.js';
import { startRekhaRefundWorker } from './services/rekhaRefund.service.js';
import { startOejaScanLifecycleWorker } from './services/scanRetention.service.js';
import { startVaultLifecycleWorker } from './services/vaultPlan.service.js';
import { startZoomLimitWorker } from './services/zoomLimit.service.js';
import { startAppointmentConfirmationWorker } from './services/appointmentConfirmation.service.js';
import { startVolunteerPushWorker } from './services/volunteerPush.service.js';
import { handleRekhaPaymentWebhook } from './controllers/rekhaPayment.controller.js';
import appRoutes from './routes/index.js';
import { watchLiveChanges } from './sockets/liveChanges.js';
import { initSocket } from './sockets/index.js'; // sk1 in your architect
import { errorHandler, notFound } from './middleware/error.middleware.js';
import logger from './utils/logger.js';
import { createAskDocOtpStore } from './services/askdocOtp.service.js';
import { createAuthModule, initializeAuthDatabase } from './src/modules/auth/index.js';

// Load environment variables
dotenv.config();
const authModule = createAuthModule();

// ── Startup: validate critical environment variables ──────────────────────────
// A missing JWT_SECRET produces confusing "invalid signature" errors at runtime.
// Catching it here provides an immediately actionable error message.
if (!process.env.JWT_SECRET) {
  logger.error('FATAL: JWT_SECRET is not set. Set it in your .env file before starting the server.');
  process.exit(1);
}

// AI worker tokens use their own secret. Without it the scan AI dispatcher and callbacks refuse to run in production.
if ((process.env.APP_ENV === 'production' || process.env.NODE_ENV === 'production')
  && (process.env.AI_SERVICE_TOKEN_SECRET || '').length < 32) {
  logger.warn('AI_SERVICE_TOKEN_SECRET (32+ characters) is not set. OejaScan AI dispatch and callbacks will be refused.');
}

// ── Process-level error guards ────────────────────────────────────────────────
// Without these, an unhandled promise rejection or uncaught exception would
// either silently crash the process (older Node) or emit a deprecation warning
// but keep running in a potentially corrupt state (newer Node).

process.on('uncaughtException', (err) => {
  // Log synchronously, then exit — the process is in an undefined state.
  logger.error('FATAL: Uncaught Exception — shutting down', { error: err });
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  // Log the rejection. In production you may want to exit; here we log and
  // allow the global errorHandler to respond to the in-flight request if any.
  logger.error('Unhandled Promise Rejection — consider exiting', {
    reason: reason instanceof Error ? reason : String(reason),
  });
  // Exit so the process manager (PM2, Docker) can restart cleanly.
  process.exit(1);
});

// Do not accept requests until MongoDB and the phone-auth persistence setup are ready.
await connectDB();
await initializeAuthDatabase();
startPrivateObjectCleanupWorker();
startRekhaBookingExpiryWorker();
startAppointmentReminderWorker();
const zoomLimitTimer = startZoomLimitWorker();
const confirmationTimer = startAppointmentConfirmationWorker();
startHospitalAuditOutboxWorker();
startRekhaAssignmentOfferWorker();
startRekhaRefundWorker();
startOejaScanLifecycleWorker();
startVaultLifecycleWorker();
startRekhaWebhookWorker();
const volunteerPushWorker = startVolunteerPushWorker();

const app = express();
app.disable('x-powered-by');

// Trust only the explicitly configured deployment proxy topology. Numeric
// values are hop counts; comma-separated values are trusted proxy addresses.
const rawTrustProxy = process.env.TRUST_PROXY?.trim();
const trustProxy = !rawTrustProxy
  ? false
  : /^\d+$/.test(rawTrustProxy)
    ? Number(rawTrustProxy)
    : rawTrustProxy.split(',').map((value) => value.trim()).filter(Boolean);
app.set('trust proxy', trustProxy);

// ── Security Headers ─────────────────────────────────────────────────────────
// Helmet sets a collection of HTTP response headers to help protect against
// common web vulnerabilities (clickjacking, MIME-sniffing, XSS, etc.).
app.locals.authRedis = authModule.redis;
app.locals.askDocOtp = createAskDocOtpStore(authModule.redis, process.env.OTP_SECRET);
app.use(helmet());

// ── Development Security & CORS ─────────────────────────────────────────────
if (process.env.NODE_ENV !== 'production') {
  // 1. Prevent indexing by search engines (tunnels are public)
  app.use((req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('X-Dev-Environment', 'true');
    next();
  });

  // 2. Restrict CORS: only allow localhost and Cloudflare tunnels
  const devCorsOptions = {
    origin: (origin, callback) => {
      // Allow requests with no origin (like mobile apps, curl, or Postman)
      if (!origin) return callback(null, true);

      const isLocalhost = origin.startsWith('http://localhost') || origin.startsWith('http://127.0.0.1');
      const isTunnel = origin.endsWith('.trycloudflare.com');

      if (isLocalhost || isTunnel) {
        callback(null, true);
      } else {
        logger.warn('Blocked cross-origin request in dev mode', { origin });
        callback(new Error('CORS not allowed for this origin in dev mode'));
      }
    },
    credentials: true
  };
  app.use(cors(devCorsOptions));
} else {
  // Production CORS — restrict to a comma-separated allowlist from the environment.
  // Set ALLOWED_ORIGINS in your production .env, e.g.:
  //   ALLOWED_ORIGINS=https://yourdomain.com,https://www.yourdomain.com
  const rawOrigins = process.env.ALLOWED_ORIGINS || '';
  if (!rawOrigins) {
    logger.warn('ALLOWED_ORIGINS is not set. No cross-origin requests will be allowed in production.');
  }
  const allowedOrigins = rawOrigins
    .split(',')
    .map(o => o.trim())
    .filter(Boolean);

  const prodCorsOptions = {
    origin: (origin, callback) => {
      // Allow server-to-server calls with no Origin header
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        logger.warn('Blocked cross-origin request in production', { origin });
        callback(new Error(`CORS policy: origin '${origin}' is not allowed`));
      }
    },
    credentials: true,
  };
  app.use(cors(prodCorsOptions));
}
// ────────────────────────────────────────────────────────────────────────────

// --- MIDDLEWARE ---
// Use IST timestamps for request logging so daily files match India Standard Time.
const istMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const getISTDateString = () => {
  const now = new Date();
  const istOffsetMinutes = 5 * 60 + 30;
  const utcTimestamp = now.getTime() + now.getTimezoneOffset() * 60000;
  const istTimestamp = utcTimestamp + istOffsetMinutes * 60000;
  const istDate = new Date(istTimestamp);

  const day = String(istDate.getUTCDate()).padStart(2, '0');
  const month = istMonths[istDate.getUTCMonth()];
  const year = istDate.getUTCFullYear();
  const hours = String(istDate.getUTCHours()).padStart(2, '0');
  const minutes = String(istDate.getUTCMinutes()).padStart(2, '0');
  const seconds = String(istDate.getUTCSeconds()).padStart(2, '0');

  return `${day}/${month}/${year}:${hours}:${minutes}:${seconds} +0530`;
};

morgan.token('ist-date', getISTDateString);
// Access logs never receive raw URLs, query strings or referrers: several routes carry time-limited file or
// share credentials in the path or query. safeLogPath() removes them and every log line gets a request ID.
app.use((req, res, next) => {
  req.id = acceptRequestId(req.headers['x-request-id'], crypto.randomUUID());
  next();
});
morgan.token('safe-path', (req) => safeLogPath(req.originalUrl));
morgan.token('request-id', (req) => req.id);
const istCombinedFormat = ':remote-addr - :remote-user [:ist-date] ":method :safe-path HTTP/:http-version" :status :res[content-length] :response-time ms id=:request-id ":user-agent"';
app.use(morgan(istCombinedFormat, { stream: logger.stream }));
if (process.env.NODE_ENV !== 'production') {
  app.use(morgan(':method :safe-path :status :response-time ms')); // also keep terminal output in development
}

// Razorpay signs the exact byte sequence. Keep this isolated route ahead of the
// global JSON parser; every existing route retains its normal JSON behavior.
app.post('/api/rekha/payments/webhook', express.raw({ type: 'application/json', limit: '128kb' }), handleRekhaPaymentWebhook);
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// --- ROUTES ---
// Mount all routes from the Master Router (r0)
// Phone/OTP endpoints are namespaced so cookie refresh cannot shadow the
// existing password-session /api/auth/refresh endpoint.
app.use('/api/auth/phone', authModule.router);
app.use('/api', appRoutes);

app.get('/', (req, res) => {
  res.send('OejaSwasthSetu API & Real-time Server is running...');
});

// Browsers automatically request /favicon.ico on every page load.
// Without this handler it falls through to notFound and creates a
// misleading [ERROR] log entry on every request. Returning 204 (No Content)
// silently satisfies the browser without logging noise.
app.get('/favicon.ico', (req, res) => res.sendStatus(204));

// --- ERROR HANDLING ---
app.use(notFound);
app.use(errorHandler);

// --- SERVER & SOCKET INITIALIZATION ---
// Create HTTP server to wrap the Express app
const httpServer = http.createServer(app);

// Initialize Socket.io (sk1)
const io = initSocket(httpServer);
const stopLiveUpdates = watchLiveChanges(io);

const PORT = process.env.PORT || 5000;

// Handle OS-level server errors (e.g. port already in use) before listen succeeds.
httpServer.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    logger.error(`Port ${PORT} is already in use. Choose a different PORT in .env.`, { error: err });
  } else {
    logger.error('HTTP server error', { error: err });
  }
  process.exit(1);
});

// IMPORTANT: Listen on httpServer, NOT app
httpServer.listen(PORT, () => {
  logger.info('Server started', {
    mode: process.env.NODE_ENV || 'development',
    port: PORT,
    sockets: 'Socket.io initialised',
  });
});

// ── Graceful shutdown logging ─────────────────────────────────────────────
// Capture stop events (SIGINT = Ctrl+C, SIGTERM = Stop-Oeja.ps1 kill)
const gracefulShutdown = (signal) => {
  logger.info(`Server stopping`, { signal, port: PORT });
  void stopLiveUpdates();
  clearInterval(zoomLimitTimer);
  clearInterval(confirmationTimer);
  volunteerPushWorker.stop();
  httpServer.close(() => {
    authModule.redis.disconnect();
    logger.info('Server stopped cleanly');
    process.exit(0);
  });
  // Force exit after 5 s if connections don't drain
  setTimeout(() => process.exit(1), 5000);
};

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
