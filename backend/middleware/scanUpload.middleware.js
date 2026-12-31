import fs from 'node:fs';
import { mkdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import mongoose from 'mongoose';
import multer from 'multer';
import ScanCase from '../models/ScanCase.js';
import ScanItem from '../models/ScanItem.js';
import logger from '../utils/logger.js';

const GIB = 1024 * 1024 * 1024;
const positive = (value, fallback) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : fallback);

export const SCAN_UPLOAD_LIMITS = Object.freeze({
  maxFiles: 30,
  maxFileBytes: positive(process.env.SCAN_UPLOAD_MAX_FILE_BYTES, GIB),
  maxRequestBytes: positive(process.env.SCAN_UPLOAD_MAX_REQUEST_BYTES, 4 * GIB),
  maxConcurrent: positive(process.env.SCAN_UPLOAD_MAX_CONCURRENT, 3),
  dailyBytesPerAccount: positive(process.env.SCAN_UPLOAD_DAILY_BYTES, 20 * GIB),
});

const TERMINAL_STATUSES = ['rejected', 'refunded', 'expired', 'signed', 'delivered'];
const uploadDir = () => process.env.SCAN_UPLOAD_TMP_DIR || path.join(tmpdir(), 'oeja-scan-uploads');

// In-flight upload budget. Each case may upload once at a time and the server runs a bounded number overall.
const activeCases = new Set();
let activeUploads = 0;

/** Test hook: clears the in-flight budget. */
export const resetScanUploadBudget = () => { activeCases.clear(); activeUploads = 0; };

// Bytes the account has already stored in the last 24 hours, read from the database so it holds across instances.
async function storedBytesToday(patientId) {
  const cases = await ScanCase.find({ patient: patientId }).select('_id').lean();
  if (!cases.length) return 0;
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [row] = await ScanItem.aggregate([
    { $match: { case: { $in: cases.map((c) => c._id) }, createdAt: { $gte: since } } },
    { $group: { _id: null, total: { $sum: '$sizeBytes' } } },
  ]);
  return row?.total ?? 0;
}

/**
 * Runs before any request body is read. Only the case owner (or an Admin) may upload, a closed case
 * accepts nothing, and the upload budget is reserved here and released when the request ends.
 */
export async function authorizeCaseUpload(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: 'Invalid case ID.' });
    const scanCase = await ScanCase.findById(id).select('patient status');
    if (!scanCase) return res.status(404).json({ message: 'Scan case not found' });

    const owner = req.user && String(scanCase.patient) === String(req.user._id);
    if (!owner && req.user?.role !== 'Admin') return res.status(403).json({ message: 'Access denied' });
    if (TERMINAL_STATUSES.includes(scanCase.status)) {
      return res.status(409).json({ message: 'This case is not accepting files.' });
    }

    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > SCAN_UPLOAD_LIMITS.maxRequestBytes) {
      return res.status(413).json({ message: 'This upload is too large. Send it in smaller batches.' });
    }

    // Quota is charged to the case owner, so an admin acting for a patient does not bypass it.
    const used = await storedBytesToday(scanCase.patient);
    if (used + (Number.isFinite(declared) ? declared : 0) > SCAN_UPLOAD_LIMITS.dailyBytesPerAccount) {
      res.set('Retry-After', '3600');
      return res.status(429).json({ message: 'The daily upload limit for this account has been reached. Try again later.' });
    }

    const key = String(scanCase._id);
    if (activeCases.has(key)) {
      return res.status(409).json({ message: 'An upload for this case is already in progress.' });
    }
    if (activeUploads >= SCAN_UPLOAD_LIMITS.maxConcurrent) {
      res.set('Retry-After', '30');
      return res.status(503).json({ message: 'The server is busy receiving other uploads. Try again shortly.' });
    }
    activeCases.add(key);
    activeUploads += 1;
    res.once('close', () => { activeCases.delete(key); activeUploads -= 1; });
    return next();
  } catch (error) {
    logger.error('authorizeCaseUpload failed', { errorName: error.name });
    return res.status(500).json({ message: 'Could not start the upload.' });
  }
}

class AggregateLimitError extends Error {
  constructor() { super('Upload exceeds the per-request size limit.'); this.code = 'LIMIT_REQUEST_BYTES'; }
}

// Streams each file to a private temp file and counts the bytes that actually arrive (not the declared length).
const boundedDiskStorage = {
  async _handleFile(req, file, cb) {
    try {
      const dir = uploadDir();
      await mkdir(dir, { recursive: true, mode: 0o700 });
      const target = path.join(dir, randomUUID());
      const counter = new Transform({
        transform(chunk, _encoding, done) {
          req.scanUploadBytes = (req.scanUploadBytes || 0) + chunk.length;
          done(req.scanUploadBytes > SCAN_UPLOAD_LIMITS.maxRequestBytes ? new AggregateLimitError() : null, chunk);
        },
      });
      try {
        await pipeline(file.stream, counter, fs.createWriteStream(target, { mode: 0o600 }));
      } catch (error) {
        await unlink(target).catch(() => {});
        throw error;
      }
      cb(null, { path: target, size: fs.statSync(target).size });
    } catch (error) {
      cb(error);
    }
  },
  _removeFile(_req, file, cb) {
    unlink(file.path).then(() => cb(null), () => cb(null));
  },
};

const parser = multer({
  storage: boundedDiskStorage,
  limits: { fileSize: SCAN_UPLOAD_LIMITS.maxFileBytes, files: SCAN_UPLOAD_LIMITS.maxFiles },
}).array('files', SCAN_UPLOAD_LIMITS.maxFiles);

/** Parses the multipart body, maps limit failures to client errors and deletes temp files when the request ends. */
export function receiveScanFiles(req, res, next) {
  res.once('close', () => {
    for (const file of req.files || []) unlink(file.path).catch(() => {});
  });
  parser(req, res, (error) => {
    if (!error) return next();
    if (error.code === 'LIMIT_FILE_SIZE' || error.code === 'LIMIT_REQUEST_BYTES') {
      return res.status(413).set('Connection', 'close').json({ message: 'This upload is too large. Send it in smaller batches.' });
    }
    if (error instanceof multer.MulterError) return res.status(400).json({ message: 'The upload could not be read.' });
    logger.error('Scan upload parsing failed', { errorName: error.name });
    return res.status(500).json({ message: 'The upload could not be stored.' });
  });
}
