import crypto from 'node:crypto';
import AuditLog from '../models/AuditLog.js';

// Magic byte signatures for allowed Vault file formats
const MAGIC_SIGNATURES = {
  'application/pdf': (buf) =>
    buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-',
  'image/jpeg': (buf) =>
    buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
  'image/png': (buf) =>
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a,
};

export const verifyMagicBytes = (buffer, declaredMimeType) => {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { valid: false, reason: 'Empty file buffer.' };
  }
  const checker = MAGIC_SIGNATURES[declaredMimeType];
  if (!checker) {
    return { valid: false, reason: `Unsupported file type: ${declaredMimeType}` };
  }
  if (!checker(buffer)) {
    return {
      valid: false,
      reason: `File content does not match declared type ${declaredMimeType}.`,
    };
  }
  return { valid: true };
};

export const computeFileSha256 = (buffer) =>
  crypto.createHash('sha256').update(buffer).digest('hex');

export const maskPhone = (phone = '') => {
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length < 4) return '****';
  return `${'*'.repeat(Math.max(0, digits.length - 4))}${digits.slice(-4)}`;
};

export const recordVaultAudit = async ({
  req = null,
  action,
  performedBy = null,
  performedByGuest = null,
  actorRole = '',
  targetPatient,
  recordId = null,
  details = '',
  metadata = {},
}) => {
  const ipAddress = req
    ? req.ip || req.socket?.remoteAddress || ''
    : '';
  const userAgent = req ? String(req.get?.('user-agent') || '').slice(0, 200) : '';

  return AuditLog.create({
    action,
    performedBy: performedBy || req?.user?._id || undefined,
    performedByGuest: performedByGuest || undefined,
    actorRole: actorRole || req?.user?.role || (performedByGuest ? 'Guest' : 'System'),
    targetPatient,
    ...(recordId ? { recordId } : {}),
    ipAddress,
    userAgent,
    metadata,
    details,
  });
};
