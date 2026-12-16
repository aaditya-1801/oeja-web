import {
  createCipheriv,
  createDecipheriv,
  createHash,
  hkdfSync,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import RekhaChatMessage from '../models/RekhaChatMessage.js';
import storage from '../adapters/storage/index.js';
import { assertChatParticipant } from './rekhaChat.service.js';
import { dispatchRekhaNotification, emitRekhaEvent } from './rekhaNotification.service.js';
import logger from '../utils/logger.js';

export const ALLOWED_CALL_AUDIO_MIME_TYPES = Object.freeze([
  'audio/webm',
  'audio/webm;codecs=opus',
  'audio/ogg',
  'audio/ogg;codecs=opus',
  'audio/mp4',
  'audio/mpeg',
  'audio/wav',
]);

export const MAX_CALL_RECORDING_BYTES = 25 * 1024 * 1024; // 25 MB (~45+ mins Opus voice)
const DEFAULT_RETENTION_DAYS = 180; // DPDP Act 2023 purpose-limited retention window

const resolveMasterSecret = () => {
  const configured = process.env.REKHA_CALL_RECORDING_SECRET || process.env.REKHA_MEETING_CODE_SECRET;
  if (typeof configured === 'string' && Buffer.byteLength(configured, 'utf8') >= 32) {
    return configured;
  }
  if (process.env.NODE_ENV !== 'production') {
    const devFallback = process.env.JWT_SECRET || 'oeja-rekha-dev-call-recording-secret-key-32bytes';
    return devFallback.length >= 32 ? devFallback : devFallback.padEnd(32, '0');
  }
  throw Object.assign(
    new Error('REKHA_CALL_RECORDING_SECRET (at least 32 bytes) must be configured in production.'),
    { status: 503, code: 'CALL_RECORDING_KEY_MISSING' },
  );
};

const deriveMasterKek = () => {
  const material = Buffer.from(resolveMasterSecret(), 'utf8');
  return Buffer.from(
    hkdfSync('sha256', material, Buffer.from('oeja-rekha-call-audit-v1'), Buffer.from('call-recording-kek'), 32),
  );
};

/**
 * Envelope AES-256-GCM encryption:
 * - Generates a fresh 256-bit DEK per call recording
 * - Encrypts audio payload with DEK (AES-256-GCM)
 * - Wraps DEK with HKDF-derived KEK (AES-256-GCM)
 * - Computes SHA-256 digest of plaintext audio for BSA Sec. 63 tamper evidence
 */
export const encryptCallRecordingBuffer = (plainBuffer) => {
  if (!Buffer.isBuffer(plainBuffer) || plainBuffer.length === 0) {
    throw Object.assign(new Error('Audio buffer is empty.'), { status: 400 });
  }
  const sha256 = createHash('sha256').update(plainBuffer).digest('hex');
  const dek = randomBytes(32);
  const dataIv = randomBytes(12);
  const dataCipher = createCipheriv('aes-256-gcm', dek, dataIv);
  const encryptedBuffer = Buffer.concat([dataCipher.update(plainBuffer), dataCipher.final()]);
  const dataAuthTag = dataCipher.getAuthTag();

  const kek = deriveMasterKek();
  const wrapIv = randomBytes(12);
  const wrapCipher = createCipheriv('aes-256-gcm', kek, wrapIv);
  const wrappedDekCipher = Buffer.concat([wrapCipher.update(dek), wrapCipher.final()]);
  const wrapTag = wrapCipher.getAuthTag();
  const wrappedDek = `v1.${wrapIv.toString('base64url')}.${wrapTag.toString('base64url')}.${wrappedDekCipher.toString('base64url')}`;

  return {
    encryptedBuffer,
    encryption: {
      algorithm: 'aes-256-gcm',
      keyVersion: 'v1',
      wrappedDek,
      iv: dataIv.toString('base64url'),
      authTag: dataAuthTag.toString('base64url'),
      sha256,
    },
  };
};

export const decryptCallRecordingBuffer = ({ encryptedBuffer, encryption }) => {
  if (!Buffer.isBuffer(encryptedBuffer) || !encryption?.wrappedDek || !encryption?.iv || !encryption?.authTag) {
    throw Object.assign(new Error('Call recording encryption metadata is incomplete.'), { status: 500 });
  }
  const [version, wrapIvB64, wrapTagB64, wrappedDekB64] = String(encryption.wrappedDek).split('.');
  if (version !== 'v1' || !wrapIvB64 || !wrapTagB64 || !wrappedDekB64) {
    throw Object.assign(new Error('Unsupported call recording key envelope version.'), { status: 500 });
  }

  const kek = deriveMasterKek();
  const unwrapDecipher = createDecipheriv('aes-256-gcm', kek, Buffer.from(wrapIvB64, 'base64url'));
  unwrapDecipher.setAuthTag(Buffer.from(wrapTagB64, 'base64url'));
  const dek = Buffer.concat([
    unwrapDecipher.update(Buffer.from(wrappedDekB64, 'base64url')),
    unwrapDecipher.final(),
  ]);

  const dataDecipher = createDecipheriv('aes-256-gcm', dek, Buffer.from(encryption.iv, 'base64url'));
  dataDecipher.setAuthTag(Buffer.from(encryption.authTag, 'base64url'));
  const plainBuffer = Buffer.concat([dataDecipher.update(encryptedBuffer), dataDecipher.final()]);

  if (encryption.sha256) {
    const computed = createHash('sha256').update(plainBuffer).digest('hex');
    const a = Buffer.from(computed, 'hex');
    const b = Buffer.from(encryption.sha256, 'hex');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw Object.assign(new Error('Call recording integrity check failed.'), {
        status: 500,
        code: 'RECORDING_INTEGRITY_ERROR',
      });
    }
  }

  return plainBuffer;
};

const sanitizeMime = (mime = '') => {
  const base = String(mime || 'audio/webm').split(';')[0].trim().toLowerCase();
  if (ALLOWED_CALL_AUDIO_MIME_TYPES.some((allowed) => allowed.startsWith(base))) return base;
  return 'audio/webm';
};

/**
 * Encrypts and archives a Rekha in-chat internet voice call recording (or missed/declined call log)
 * directly inside the booking chat thread for tamper-evident audit, notifying both parties.
 */
export const saveEncryptedCallRecording = async ({
  bookingId,
  user,
  helperId = null,
  callId = '',
  status = 'completed',
  startedAt = null,
  endedAt = null,
  durationSeconds = 0,
  audioBuffer = null,
  mimeType = 'audio/webm',
  callerConsentedAt = null,
  calleeConsentedAt = null,
  req = null,
}) => {
  const { booking, role } = await assertChatParticipant({ bookingId, user, helperId });

  const resolvedCallId = String(callId || randomUUID()).replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 100) || randomUUID();
  const validStatus = ['completed', 'missed', 'declined', 'failed'].includes(status) ? status : 'completed';
  const startDt = startedAt && Number.isFinite(new Date(startedAt).getTime()) ? new Date(startedAt) : new Date();
  const endDt = endedAt && Number.isFinite(new Date(endedAt).getTime()) ? new Date(endedAt) : new Date();
  const safeDuration = Math.max(0, Math.round(Number(durationSeconds) || 0));

  let recordingObjectKey = '';
  let recordingSizeBytes = 0;
  let encryptionMeta = undefined;
  const normalizedMime = sanitizeMime(mimeType);

  if (audioBuffer && Buffer.isBuffer(audioBuffer) && audioBuffer.length > 0) {
    if (audioBuffer.length > MAX_CALL_RECORDING_BYTES) {
      throw Object.assign(new Error('Call recording exceeds maximum 25 MB audit size limit.'), { status: 413 });
    }
    const { encryptedBuffer, encryption } = encryptCallRecordingBuffer(audioBuffer);
    recordingObjectKey = `patients/${booking.patient}/rekha/${booking._id}/calls/${resolvedCallId}.enc`;
    await storage.putObject(recordingObjectKey, encryptedBuffer, 'application/octet-stream');
    recordingSizeBytes = audioBuffer.length;
    encryptionMeta = encryption;
  }

  const retentionDays = Number(process.env.REKHA_CALL_RETENTION_DAYS) || DEFAULT_RETENTION_DAYS;
  const retentionUntil = new Date(Date.now() + retentionDays * 86_400_000);

  const helperUserId = booking.helper?.user?._id || booking.helper?.user || null;
  const calleeUserId = role === 'Helper' ? booking.bookedBy : helperUserId;
  const senderName = `${user.firstName || ''} ${user.lastName || ''}`.trim() || role;

  const mins = Math.floor(safeDuration / 60);
  const secs = String(safeDuration % 60).padStart(2, '0');
  const durationLabel = `${mins}:${secs}`;
  const summaryText = validStatus === 'completed'
    ? `Internet Voice Call (${durationLabel}) — ${recordingObjectKey ? 'AES-256-GCM Encrypted & Saved for Audit' : 'Call Logged'}`
    : validStatus === 'missed'
      ? 'Missed Internet Voice Call'
      : validStatus === 'declined'
        ? 'Declined Internet Voice Call'
        : 'Internet Voice Call Failed';

  const created = await RekhaChatMessage.create({
    booking: booking._id,
    senderUser: user._id,
    senderRole: role,
    senderName,
    messageType: 'call_recording',
    text: summaryText,
    callRecording: {
      callId: resolvedCallId,
      callerUser: user._id,
      callerRole: role,
      calleeUser: calleeUserId,
      status: validStatus,
      startedAt: startDt,
      endedAt: endDt,
      durationSeconds: safeDuration,
      recordingObjectKey,
      recordingMimeType: normalizedMime,
      recordingSizeBytes,
      encryption: encryptionMeta,
      consent: {
        callerConsentedAt: callerConsentedAt ? new Date(callerConsentedAt) : startDt,
        calleeConsentedAt: calleeConsentedAt ? new Date(calleeConsentedAt) : (validStatus === 'completed' ? startDt : null),
        noticeVersion: 'rekha-voip-audit-v1',
      },
      retentionUntil,
    },
    auditMeta: {
      ip: String(req?.ip || '').slice(0, 80),
      userAgent: String(req?.get?.('user-agent') || '').slice(0, 300),
      recordedAt: new Date(),
    },
  });

  // Strip sensitive encryption keys before broadcasting/returning
  const obj = created.toObject();
  if (obj.callRecording?.encryption) {
    obj.callRecording.encryption = {
      algorithm: obj.callRecording.encryption.algorithm,
      keyVersion: obj.callRecording.encryption.keyVersion,
      sha256: obj.callRecording.encryption.sha256,
    };
  }

  emitRekhaEvent({
    bookingId: String(booking._id),
    userIds: [booking.bookedBy, helperUserId].filter(Boolean),
    event: 'rekha:chat_message',
    payload: obj,
    notifyOps: true,
  });

  const recipients = [booking.bookedBy, helperUserId].filter(Boolean);
  await dispatchRekhaNotification({
    recipients,
    type: 'RekhaCall',
    title: validStatus === 'missed' ? 'Missed Oeja Rekha Voice Call' : 'Oeja Rekha Call Recorded & Encrypted',
    message: validStatus === 'missed'
      ? `${senderName} tried calling you regarding ${booking.hospitalName || 'your Rekha booking'}.`
      : `${summaryText} for ${booking.hospitalName || 'your Rekha booking'}.`,
    bookingId: booking._id,
    actionUrl: `/patient/rekha/bookings/${booking._id}`,
    priority: validStatus === 'missed' ? 'high' : 'normal',
    meta: { bookingId: String(booking._id), callId: resolvedCallId, status: validStatus },
  }).catch(() => {});

  return obj;
};

/**
 * Decrypts and streams a stored call recording ONLY to authorized participants:
 * Booker, Assigned Helper, or Admin Ops (all playback access is logged for audit).
 */
export const getDecryptedCallRecording = async ({
  bookingId,
  messageId,
  user,
  helperId = null,
  req = null,
}) => {
  const { booking, role } = await assertChatParticipant({ bookingId, user, helperId });

  const message = await RekhaChatMessage.findOne({
    _id: messageId,
    booking: booking._id,
    messageType: 'call_recording',
  }).select('+callRecording.encryption.wrappedDek +callRecording.encryption.iv +callRecording.encryption.authTag');

  if (!message || !message.callRecording?.recordingObjectKey) {
    throw Object.assign(new Error('Encrypted call recording not found for this message.'), { status: 404 });
  }

  const encryptedBuffer = await storage.getObjectBuffer(message.callRecording.recordingObjectKey);
  const plainBuffer = decryptCallRecordingBuffer({
    encryptedBuffer,
    encryption: message.callRecording.encryption,
  });

  // Record audit log of playback access (DPDP accountability)
  await RekhaChatMessage.updateOne(
    { _id: message._id },
    {
      $push: {
        'callRecording.playbackAuditLog': {
          userId: user._id,
          role,
          accessedAt: new Date(),
          ip: String(req?.ip || '').slice(0, 80),
        },
      },
    },
  ).catch((err) => logger.warn('Could not append call playback audit log', { error: err?.message }));

  return {
    buffer: plainBuffer,
    mimeType: message.callRecording.recordingMimeType || 'audio/webm',
    filename: `rekha-call-${message.callRecording.callId || message._id}.webm`,
    sha256: message.callRecording.encryption?.sha256 || '',
  };
};
