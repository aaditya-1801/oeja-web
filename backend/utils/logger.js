/**
 * Lightweight structured logger for SwasthSetu backend.
 *
 * - In production (NODE_ENV=production): outputs a single JSON line per entry
 *   so log aggregators (Datadog, CloudWatch, Papertrail) can parse fields directly.
 * - In development: outputs a colour-coded, human-readable format.
 *
 * Usage:
 *   import logger from '../utils/logger.js';
 *   logger.info('Server started', { port: 5000 });
 *   logger.warn('Rate limit hit', { ip: '1.2.3.4' });
 *   logger.error('DB query failed', { model: 'User', error });
 *   logger.debug('File received', { file: req.file });  // no-op in production
 */

const isProd = process.env.NODE_ENV === 'production';

// ANSI colour codes for development pretty-printing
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
    // Stack traces are always logged server-side; they are never sent to the client.
    stack:   err.stack,
    // Preserve extra properties (e.g. Mongoose ValidationError details)
    ...(err.code     !== undefined && { code:    err.code }),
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

  if (isProd) {
    // ── Production: single JSON line ─────────────────────────────────────────
    // Using process.stdout.write avoids extra newlines and is more performant
    // than console.log for high-throughput log aggregation.
    const entry = JSON.stringify({ level, timestamp, message, ...serialisedMeta });
    if (level === 'error') {
      process.stderr.write(entry + '\n');
    } else {
      process.stdout.write(entry + '\n');
    }
  } else {
    // ── Development: human-readable pretty print ──────────────────────────────
    const colour  = LEVEL_COLOUR[level] || COLOURS.reset;
    const prefix  = `${COLOURS.grey}${timestamp}${COLOURS.reset} ${colour}[${level.toUpperCase()}]${COLOURS.reset}`;
    const hasMeta = Object.keys(serialisedMeta).length > 0;

    if (hasMeta) {
      // Pretty-print the meta object so nested objects (like stacks) are readable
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
};

export default logger;
