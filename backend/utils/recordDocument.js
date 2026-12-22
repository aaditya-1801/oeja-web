import axios from 'axios';
import storage from '../adapters/storage/index.js';
import { VAULT_ALLOWED_MIME_TYPES } from '../constants/vault.js';
import { verifyMagicBytes } from './vaultFileSecurity.js';

export const documentFilename = (name, mimeType) => {
  const extension = VAULT_ALLOWED_MIME_TYPES[mimeType];
  const clean = String(name || 'health-record').split(/[\\/]/).pop()
    .replace(/[^\p{L}\p{M}\p{N} ._-]/gu, '_').trim() || 'health-record';
  if (!extension) return clean.slice(0, 120);
  const suffix = clean.match(/\.([a-z0-9]+)$/i);
  const matches = suffix && (suffix[1].toLowerCase() === extension ||
    (extension === 'jpg' && suffix[1].toLowerCase() === 'jpeg'));
  const ending = matches ? suffix[0] : `.${extension}`;
  const base = matches ? clean.slice(0, -ending.length) : clean;
  return `${base.slice(0, 180 - ending.length)}${ending}`;
};

export const sendRecordDocument = (res, buffer, name) => {
  const mimeType = Object.keys(VAULT_ALLOWED_MIME_TYPES).find((type) => verifyMagicBytes(buffer, type).valid);
  if (!mimeType) return res.status(415).json({ message: 'This document format cannot be previewed.' });
  const filename = documentFilename(name, mimeType);
  const asciiName = filename.replace(/[^a-zA-Z0-9 ._-]/g, '_');
  res.setHeader('Content-Type', mimeType);
  res.setHeader('Content-Disposition', `inline; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(filename)}`);
  res.setHeader('Cache-Control', 'no-store, private, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(200).send(buffer);
};

// Read only a record already authorized by its calling controller.
export const sendStoredMedicalDocument = async (res, record) => {
  const filename = record.originalFilename || record.title || record.diagnosis || 'medical-record';
  if (record.fileKey) {
    const { buffer } = await storage.getObjectBuffer(record.fileKey);
    return sendRecordDocument(res, buffer, filename);
  }
  if (!record.fileUrl) return res.status(404).json({ message: 'Medical document not found.' });
  const url = new URL(record.fileUrl);
  if (url.protocol !== 'https:' || url.hostname !== 'res.cloudinary.com' || url.port || url.username || url.password) {
    return res.status(422).json({ message: 'This older document has an unsupported storage link.' });
  }
  const response = await axios.get(url.href, {
    responseType: 'arraybuffer', timeout: 20000, maxRedirects: 0,
    maxContentLength: 15 * 1024 * 1024,
  });
  return sendRecordDocument(res, Buffer.from(response.data), filename);
};
