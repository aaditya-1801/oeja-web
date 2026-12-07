import { randomUUID } from 'node:crypto';
import storage from '../adapters/storage/index.js';
import { VAULT_ALLOWED_MIME_TYPES } from '../constants/vault.js';
import LabBooking from '../models/LabBooking.js';
import Partner from '../models/Partner.js';
import { getIO } from '../sockets/index.js';
import logger from '../utils/logger.js';
import { verifyMagicBytes } from '../utils/vaultFileSecurity.js';

const OPEN = ['new', 'accepted', 'progress'];
const PREVIOUS = { accepted: 'new', progress: 'accepted', declined: 'new' };
const BOOKING_FIELDS = 'reference testName collectionMode collectionAddress scheduledAt status report.uploadedAt';
const REPORT_TTL_SECONDS = 120;

function notifyChange(userId) {
  try {
    getIO().to(String(userId)).emit('lab.operations-changed');
  } catch (error) {
    logger.debug('Could not broadcast lab update', { errorName: error.name });
  }
}

const bookingScope = (req) => ({ _id: req.params.id, lab: req.lab._id });

async function discardReport(fileKey, bookingId) {
  await storage.deleteObject(fileKey).catch((error) => {
    logger.warn('Could not clean up an unattached lab report', { bookingId, errorName: error.name });
  });
}

export async function requireLab(req, res, next) {
  const lab = await Partner.findOne({
    user: req.user._id,
    partnerType: 'Lab',
    verificationStatus: { $ne: 'Rejected' },
    $or: [{ isVerified: true }, { verificationStatus: 'Fully Operational' }],
  }).select('facilities').lean();
  if (!lab) return res.status(403).json({ message: 'A verified lab account is required.' });
  req.lab = lab;
  return next();
}

export async function getLabOperations(req, res) {
  const lab = req.lab._id;
  const [active, closed] = await Promise.all([
    LabBooking.find({ lab, status: { $in: OPEN } }).select(BOOKING_FIELDS).sort({ scheduledAt: 1, _id: 1 }).lean(),
    LabBooking.find({ lab, status: { $in: ['done', 'declined'] } }).select(BOOKING_FIELDS).sort({ updatedAt: -1, _id: -1 }).limit(50).lean(),
  ]);
  return res.json({ bookings: [...active, ...closed], tests: req.lab.facilities ?? [] });
}

export async function createLabBooking(req, res) {
  const lab = req.lab._id;
  const { requestKey, reference, testName, collectionMode, collectionAddress, scheduledAt } = req.body;
  const previous = await LabBooking.findOne({ lab, requestKey }).select('_id').lean();
  if (previous) return res.status(200).json({ id: previous._id });
  if (!req.lab.facilities?.includes(testName)) {
    return res.status(400).json({ message: 'Select a test listed by this lab.' });
  }

  try {
    const booking = await LabBooking.create({ lab, requestKey, reference, testName, collectionMode, collectionAddress, scheduledAt });
    notifyChange(req.user._id);
    return res.status(201).json({ id: booking._id });
  } catch (error) {
    if (error.code === 11000) {
      const existing = await LabBooking.findOne({ lab, requestKey }).select('_id').lean();
      if (existing) return res.status(200).json({ id: existing._id });
    }
    throw error;
  }
}

export async function updateLabBooking(req, res) {
  const scope = bookingScope(req);
  const { status } = req.body;
  const result = await LabBooking.updateOne({ ...scope, status: PREVIOUS[status] }, { $set: { status } });
  if (result.matchedCount) {
    notifyChange(req.user._id);
    return res.sendStatus(204);
  }

  const booking = await LabBooking.findOne(scope).select('status').lean();
  if (!booking) return res.status(404).json({ message: 'Lab booking not found.' });
  if (booking.status === status) return res.sendStatus(204);
  return res.status(409).json({ message: 'This booking has already changed. Refresh it before continuing.' });
}

export async function attachLabReport(req, res) {
  const scope = bookingScope(req);
  const booking = await LabBooking.findOne(scope).select('status report.uploadedAt').lean();
  if (!booking) return res.status(404).json({ message: 'Lab booking not found.' });
  if (booking.status === 'done' && booking.report?.uploadedAt) return res.sendStatus(204);
  if (booking.status !== 'progress') {
    return res.status(409).json({ message: 'Mark the sample collected before attaching a report.' });
  }
  if (!req.file) return res.status(400).json({ message: 'Choose a PDF, JPEG, or PNG report.' });
  const { buffer, mimetype } = req.file;
  const file = verifyMagicBytes(buffer, mimetype);
  if (!file.valid) return res.status(400).json({ message: file.reason });

  const fileKey = `lab-bookings/${scope.lab}/${booking._id}/${randomUUID()}.${VAULT_ALLOWED_MIME_TYPES[mimetype]}`;
  try {
    await storage.putObject(fileKey, buffer, mimetype);
  } catch (error) {
    await discardReport(fileKey, booking._id);
    throw error;
  }

  const afterUpload = { $set: {
    status: 'done', report: { fileKey, mimeType: mimetype, uploadedAt: new Date() },
  } };
  let attached;
  try {
    attached = await LabBooking.updateOne({ ...scope, status: 'progress' }, afterUpload);
  } catch (error) {
    // A lost database response can hide a committed write. Keep the file if its linkage cannot be verified.
    const saved = await LabBooking.exists({ ...scope, 'report.fileKey': fileKey }).catch(() => undefined);
    if (saved) {
      notifyChange(req.user._id);
      return res.sendStatus(204);
    }
    if (saved === null) await discardReport(fileKey, booking._id);
    throw error;
  }
  if (!attached.matchedCount) {
    // A concurrent upload won the status transition. This attempt used its own storage key.
    await discardReport(fileKey, booking._id);
    const completed = await LabBooking.exists({ ...scope, status: 'done', 'report.uploadedAt': { $exists: true } });
    if (completed) return res.sendStatus(204);
    return res.status(409).json({ message: 'This booking changed before the report could be attached.' });
  }
  notifyChange(req.user._id);
  return res.sendStatus(204);
}

export async function getLabReportLink(req, res) {
  const booking = await LabBooking.findOne(bookingScope(req)).select('status report.mimeType +report.fileKey').lean();
  if (booking?.status !== 'done' || !booking.report?.fileKey) {
    return res.status(404).json({ message: 'Report not found.' });
  }

  const filename = `lab-report.${VAULT_ALLOWED_MIME_TYPES[booking.report.mimeType]}`;
  const url = await storage.getUrl(booking.report.fileKey, REPORT_TTL_SECONDS, { filename, inline: false });
  res.set('Cache-Control', 'no-store');
  return res.json({
    ...(storage.backendName === 'local' ? { path: new URL(url).pathname } : { url }),
    expiresIn: REPORT_TTL_SECONDS,
  });
}
