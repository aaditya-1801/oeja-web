// ABDM callback receiver logic (blueprint §4.1).
//   1. log the raw callback (encrypted)  2. caller answers 202  3. queue a job, never work in the request.
// Handlers for specific callbacks (link token, consent notify, data push...) are added by Tasks 8 and 9
// through registerAbdmHandler(); until then every callback is logged and marked processed.

import crypto from 'node:crypto';
import AbdmCallbackLog from '../models/AbdmCallbackLog.js';
import { encryptText } from '../utils/abdmCrypto.js';
import queueService from './queue.service.js';
import logger from '../utils/logger.js';

const KEEP_HEADERS = ['request-id', 'timestamp', 'x-cm-id', 'x-hip-id', 'x-hiu-id', 'content-type', 'content-length', 'user-agent'];

/** Only allow-listed headers are stored. Authorization, cookies and tokens are never persisted. */
export const sanitizeHeaders = (headers = {}) => {
  const out = {};
  for (const name of KEEP_HEADERS) {
    if (headers[name] !== undefined) out[name] = String(headers[name]).slice(0, 200);
  }
  return out;
};

const safeParse = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

/** ABDM sends the ID in the REQUEST-ID header; the on-* body repeats it as resp.requestId. */
export const extractRequestId = (headers = {}, body = null) => {
  const id = headers['request-id'] || body?.requestId || body?.resp?.requestId || body?.response?.requestId || '';
  return String(id).slice(0, 128) || undefined;
};

/** Normalise "/abdm/v3/x/" style paths to "/v3/x". */
export const normalizeCallbackPath = (urlPath = '') =>
  `/${String(urlPath).split('?')[0].replace(/^\/+abdm(?=\/|$)/, '').replace(/^\/+|\/+$/g, '')}`.slice(0, 500);

// ── Handler registry (filled by Tasks 8 and 9) ──────────────────────────────
const handlers = [];
/** registerAbdmHandler(/on-generate-token$/, async ({ path, requestId, body }) => {...}) */
export const registerAbdmHandler = (pattern, fn) => handlers.push({ pattern, fn });

/** Step 1: persist the raw callback. Never throws – the gateway must always get its 202. */
export const logRawCallback = async (req) => {
  const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
  const headers = sanitizeHeaders(req.headers);
  const parsed = raw ? safeParse(raw) : null;
  const entry = {
    path: normalizeCallbackPath(req.originalUrl || req.path),
    method: req.method,
    requestId: extractRequestId(headers, parsed),
    headers,
    authPresent: Boolean(req.headers?.authorization),
    bodyHash: crypto.createHash('sha256').update(raw).digest('hex'),
    bodyBytes: Buffer.byteLength(raw),
    ip: req.ip,
  };
  try {
    const doc = await AbdmCallbackLog.create({ ...entry, body: raw ? encryptText(raw) : '' });
    return doc;
  } catch (error) {
    // Do not log the body. Path + request ID is enough to ask ABDM for a replay.
    logger.error('ABDM callback could not be stored', { path: entry.path, requestId: entry.requestId, errorName: error.name, message: error.message });
    return null;
  }
};

/** Step 3: queue the job. Runs after the response has been sent. */
export const queueCallback = (logDoc) => {
  if (!logDoc?._id) return null;
  const jobId = queueService.enqueue('abdm.callback', { logId: String(logDoc._id) });
  AbdmCallbackLog.updateOne({ _id: logDoc._id }, { jobId }).catch(() => {});
  return jobId;
};

/** Worker side (called from queue.service.js case 'abdm.callback'). */
export const processCallback = async ({ logId }) => {
  const log = await AbdmCallbackLog.findOneAndUpdate({ _id: logId, status: { $in: ['received', 'failed'] } }, { status: 'processing' }, { new: true });
  if (!log) return; // already handled (duplicate job)
  try {
    const match = handlers.find((h) => h.pattern.test(log.path));
    if (match) {
      const { decryptText } = await import('../utils/abdmCrypto.js');
      const body = log.body ? safeParse(decryptText(log.body)) : null;
      await match.fn({ path: log.path, requestId: log.requestId, body, logId: log._id });
    } else {
      logger.info('ABDM callback logged, no handler yet', { path: log.path, requestId: log.requestId });
    }
    await AbdmCallbackLog.updateOne({ _id: log._id }, { status: 'processed', processedAt: new Date(), error: null });
  } catch (error) {
    await AbdmCallbackLog.updateOne({ _id: log._id }, { status: 'failed', error: String(error.message).slice(0, 500) });
    throw error;
  }
};
