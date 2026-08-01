/**
 * Lightweight structured logger for OejaSwasthSetu backend.
 *
 * - In production (NODE_ENV=production): outputs a single JSON line per entry.
 * - In development: outputs a colour-coded, human-readable format.
 * - In ALL environments: writes to a daily rotating log file in /logs/.
 *   This includes server start/stop events, all API requests (via morgan),
 *   and all errors caught by the global error handler.
 *
 * Usage:
 *   import logger from '../utils/logger.js';
 *   logger.info('Server started', { port: 5000 });
 *   logger.warn('Rate limit hit', { ip: '1.2.3.4' });
 *   logger.error('DB query failed', { model: 'User', error });
 *   logger.debug('File received', { file: req.file });  // no-op in production
 */

import fs   from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);

// ── Log file setup ──────────────────────────────────────────────────────────
// Resolve the shared logs/ directory that sits at the project root.
// Structure: backend/utils/logger.js → ../../logs/
const LOG_DIR = path.resolve(__dirname, '../../logs');

if (!fs.existsSync(LOG_DIR)) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
}

/**
 * Returns the absolute path of today's log file, e.g. logs/2026-07-10.log
 */
function getISTDateString() {
  // Use India Standard Time for log file names.
  // This ensures midnight in IST remains in the current IST date file.
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function getDailyLogPath() {
  const date = getISTDateString();
  return path.join(LOG_DIR, `${date}.log`);
}

/**
 * Appends a plain-text line to the daily log file.
 * Uses synchronous write so logs are never lost on process.exit().
 */
function writeToFile(line) {
  try {
    fs.appendFileSync(getDailyLogPath(), line + '\n', 'utf8');
  } catch {
    // If file write fails, silently continue — never crash because of logging.
  }
}

// ── Helpers ─────────────────────────────────────────────────────────────────
const isProd = process.env.NODE_ENV === 'production';

const COLOURS = {
  reset:  '\x1b[0m',
  red:    '\x1b[31m',
  yellow: '\x1b[33m',
  cyan:   '\x1b[36m',
  grey:   '\x1b[90m',
};

const LEVEL_COLOUR = {
  error: COLOURS.red,
  warn:  COLOURS.yellow,
  info:  COLOURS.cyan,
  debug: COLOURS.grey,
};

/**
 * Serialises an Error object into a plain object so it appears in JSON output.
 */
const serialiseError = (err) => {
  if (!(err instanceof Error)) return err;
  return {
    name:    err.name,
    message: err.message,
    stack:   err.stack,
    ...(err.code       !== undefined && { code:       err.code }),
    ...(err.statusCode !== undefined && { statusCode: err.statusCode }),
  };
};

/**
 * Core log function.
 *
 * @param {'error'|'warn'|'info'|'debug'} level
 * @param {string} message
 * @param {Record<string, *>} [meta] - any extra structured context
 */
const log = (level, message, meta = {}) => {
  // In production, skip debug messages entirely to avoid noise.
  if (isProd && level === 'debug') return;

  const timestamp = new Date().toISOString();

  // Serialise any Error objects inside meta so they appear in JSON output.
  const serialisedMeta = {};
  for (const [key, value] of Object.entries(meta)) {
    serialisedMeta[key] = value instanceof Error ? serialiseError(value) : value;
  }

  // ── Write to file (all environments) ──────────────────────────────────────
  // Plain-text format matches the PowerShell toolkit logs for easy reading.
  const hasMeta      = Object.keys(serialisedMeta).length > 0;
  const metaSuffix   = hasMeta ? ' ' + JSON.stringify(serialisedMeta) : '';
  const fileLogLine  = `${timestamp} [${level.toUpperCase()}] ${message}${metaSuffix}`;
  writeToFile(fileLogLine);

  // ── Write to console ───────────────────────────────────────────────────────
  if (isProd) {
    const entry = JSON.stringify({ level, timestamp, message, ...serialisedMeta });
    if (level === 'error') {
      process.stderr.write(entry + '\n');
    } else {
      process.stdout.write(entry + '\n');
    }
  } else {
    const colour  = LEVEL_COLOUR[level] || COLOURS.reset;
    const prefix  = `${COLOURS.grey}${timestamp}${COLOURS.reset} ${colour}[${level.toUpperCase()}]${COLOURS.reset}`;

    if (hasMeta) {
      console.log(`${prefix} ${message}`, serialisedMeta);
    } else {
      console.log(`${prefix} ${message}`);
    }
  }
};

const logger = {
  /**
   * Log a critical error. Always include the raw Error as { error } in meta.
   * @param {string} message
   * @param {Record<string, *>} [meta]
   */
  error: (message, meta = {}) => log('error', message, meta),

  /**
   * Log a recoverable warning (e.g. auth failure, external service degraded).
   * @param {string} message
   * @param {Record<string, *>} [meta]
   */
  warn: (message, meta = {}) => log('warn', message, meta),

  /**
   * Log a normal operational event (server start, DB connected, etc.).
   * @param {string} message
   * @param {Record<string, *>} [meta]
   */
  info: (message, meta = {}) => log('info', message, meta),

  /**
   * Log verbose debugging information. No-op in production.
   * @param {string} message
   * @param {Record<string, *>} [meta]
   */
  debug: (message, meta = {}) => log('debug', message, meta),

  /**
   * Returns a morgan-compatible write stream so morgan API request logs
   * are written to the same daily log file as all other logger output.
   * Usage: morgan('combined', { stream: logger.stream })
   */
  stream: {
    write: (message) => writeToFile(message.trimEnd()),
  },
};

export default logger;
