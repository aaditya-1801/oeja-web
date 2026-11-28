import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

const secret = () => {
  const value = process.env.REKHA_MEETING_CODE_SECRET;
  if (typeof value !== 'string' || Buffer.byteLength(value) < 32) {
    throw Object.assign(new Error('REKHA_MEETING_CODE_SECRET must contain at least 32 bytes.'), { code: 'MEETING_CODE_NOT_CONFIGURED' });
  }
  const material = Buffer.from(value, 'utf8');
  return {
    hashKey: Buffer.from(hkdfSync('sha256', material, Buffer.from('oeja-rekha-v1'), Buffer.from('meeting-code-hmac'), 32)),
    encryptionKey: Buffer.from(hkdfSync('sha256', material, Buffer.from('oeja-rekha-v1'), Buffer.from('meeting-code-aes-gcm'), 32)),
  };
};

export const assertMeetingCodeConfigured = () => { secret(); return true; };

export const createMeetingCode = () => String(randomInt(0, 10_000)).padStart(4, '0');

export const hashMeetingCode = (code) => createHmac('sha256', secret().hashKey).update(code, 'utf8').digest('hex');

export const verifyMeetingCode = (code, expectedHash) => {
  if (typeof code !== 'string' || !/^\d{4}$/.test(code) || typeof expectedHash !== 'string' || !/^[a-f0-9]{64}$/i.test(expectedHash)) return false;
  const supplied = Buffer.from(hashMeetingCode(code), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
};

export const encryptMeetingCode = (code) => {
  const { encryptionKey } = secret();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey, iv);
  const ciphertext = Buffer.concat([cipher.update(code, 'utf8'), cipher.final()]);
  return `v1.${iv.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${ciphertext.toString('base64url')}`;
};

export const decryptMeetingCode = (encrypted) => {
  const { encryptionKey } = secret();
  const [version, ivValue, tagValue, ciphertextValue] = String(encrypted || '').split('.');
  if (version !== 'v1' || !ivValue || !tagValue || !ciphertextValue) throw new Error('Stored meeting code cannot be decrypted.');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey, Buffer.from(ivValue, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagValue, 'base64url'));
  const plaintext = Buffer.concat([decipher.update(Buffer.from(ciphertextValue, 'base64url')), decipher.final()]).toString('utf8');
  if (!/^\d{4}$/.test(plaintext)) throw new Error('Stored meeting code is malformed.');
  return plaintext;
};
