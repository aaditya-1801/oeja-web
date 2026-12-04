//  AES-256-GCM helpers for data we must store encrypted at rest (blueprint §4.6, §7).
// Used for AbdmCallbackLog.body now; Task 8/9 reuse it for AbdmConsent.keyMaterial.
// Format: "v1:<iv b64>:<tag b64>:<ciphertext b64>". The "v1" prefix lets us rotate the scheme later.

import crypto from 'node:crypto';
import abdmConfig from '../config/abdm.js';

const VERSION = 'v1';

const parseKey = (raw) => {
  const value = String(raw || '').trim();
  if (/^[a-f0-9]{64}$/i.test(value)) return Buffer.from(value, 'hex');
  const buf = Buffer.from(value, 'base64');
  return buf.length === 32 ? buf : null;
};

/** Resolve the 32-byte key. In mock mode only, fall back to a key derived from JWT_SECRET so local dev works. */
export const resolveKey = (raw = abdmConfig.callbackEncKey) => {
  const key = parseKey(raw);
  if (key) return key;
  if (abdmConfig.isMock && process.env.JWT_SECRET) {
    return crypto.createHash('sha256').update(`abdm-mock:${process.env.JWT_SECRET}`).digest();
  }
  throw new Error('ABDM_CALLBACK_ENC_KEY must be 32 bytes (64 hex chars or base64).');
};

export const encryptText = (plain, key = resolveKey()) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return [VERSION, iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join(':');
};

export const decryptText = (payload, key = resolveKey()) => {
  const [version, iv, tag, data] = String(payload || '').split(':');
  if (version !== VERSION || !iv || !tag || data === undefined) throw new Error('Unsupported encrypted payload format.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
};
