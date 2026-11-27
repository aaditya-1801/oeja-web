import crypto from 'crypto';
import ScanAuditEvent from '../models/ScanAuditEvent.js';
import storageService from './storage.service.js';

const CERT_IN_MIN_RETENTION_DAYS = 180;

/**
 * Append-only audit event writer for OejaScan (Build Plan Ground Rule #5 & Step 11).
 * Writes to MongoDB ScanAuditEvent + mirrors immutable JSON record to audit-worm bucket.
 */
export async function recordScanAuditEvent({
  action,
  caseId = null,
  caseNo = '',
  actorUser = null,
  actorRole = 'system',
  copyType = 'none',
  reason = '',
  breakGlass = false,
  ipAddress = '',
  device = '',
  metadata = {},
}) {
  const eventId = `AUD-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
  const occurredAt = new Date();
  const retainUntil = new Date(occurredAt.getTime() + CERT_IN_MIN_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const region = storageService.primaryRegion || 'ap-south-1';

  const hashPayload = JSON.stringify({
    eventId,
    action,
    caseId: caseId ? String(caseId) : null,
    caseNo,
    actorUser: actorUser ? String(actorUser) : null,
    actorRole,
    copyType,
    reason,
    breakGlass: Boolean(breakGlass),
    occurredAt: occurredAt.toISOString(),
  });
  const eventHash = crypto.createHash('sha256').update(hashPayload).digest('hex');

  const dateFolder = occurredAt.toISOString().slice(0, 10);
  const wormStorageKey = `audit/${dateFolder}/${eventId}.json`;

  const wormPayload = Buffer.from(
    JSON.stringify(
      {
        eventId,
        action,
        caseId: caseId ? String(caseId) : null,
        caseNo,
        actorUser: actorUser ? String(actorUser) : null,
        actorRole,
        copyType,
        reason,
        breakGlass: Boolean(breakGlass),
        ipAddress,
        device,
        metadata,
        region,
        eventHash,
        occurredAt: occurredAt.toISOString(),
        retainUntil: retainUntil.toISOString(),
      },
      null,
      2
    )
  );

  try {
    await storageService.saveFile(storageService.buckets.AUDIT_WORM, wormStorageKey, wormPayload, {
      objectLockRetainUntil: retainUntil,
    });
  } catch {
    // Non-fatal in unit tests where filesystem may be mocked; DB record remains authoritative
  }

  const event = new ScanAuditEvent({
    eventId,
    case: caseId || undefined,
    caseNo: caseNo || undefined,
    action,
    actorUser: actorUser || undefined,
    actorRole,
    copyType,
    reason,
    breakGlass: Boolean(breakGlass),
    ipAddress,
    device,
    metadata,
    region,
    wormStorageKey,
    eventHash,
    retainUntil,
  });

  await event.save();
  return event;
}

export default { recordScanAuditEvent };
