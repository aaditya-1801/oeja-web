import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import RekhaLocalPrivateDocument from '../models/RekhaLocalPrivateDocument.js';

const PREFIX = 'local-rekha-kyc/';
const MAX_BYTES = 10 * 1024 * 1024;
const CONTENT_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png']);
const TOKEN_ISSUER = 'oeja-rekha-local-documents';

export const isLocalPrivateDocumentKey = (key) => typeof key === 'string' && key.startsWith(PREFIX);
export const useLocalPrivateStorage = (env) => env.NODE_ENV === 'development' && !env.REKHA_PRIVATE_BUCKET;

export const createRekhaLocalPrivateStorage = ({
  env = process.env,
  DocumentModel = RekhaLocalPrivateDocument,
} = {}) => {
  const secret = (purpose) => {
    if (env.NODE_ENV !== 'development' || !env.JWT_SECRET) {
      throw new Error('Local Rekha document storage is restricted to configured development servers.');
    }
    return Buffer.from(crypto.hkdfSync('sha256', env.JWT_SECRET, TOKEN_ISSUER, purpose, 32));
  };
  const checkKey = (key) => {
    if (typeof key !== 'string' || !/^local-rekha-kyc\/[a-f0-9]{24}\/(?:kyc|policeverification)-[a-f0-9-]{36}$/i.test(key)) {
      throw new Error('Invalid local Rekha document key.');
    }
  };

  const store = async ({ key, buffer, contentType }) => {
    checkKey(key);
    if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > MAX_BYTES || !CONTENT_TYPES.has(contentType)) {
      throw new Error('Invalid verification document.');
    }
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', secret('document-encryption'), iv);
    cipher.setAAD(Buffer.from(key + ':' + contentType));
    const ciphertext = Buffer.concat([cipher.update(buffer), cipher.final()]);
    await DocumentModel.create({ _id: key, ciphertext, iv, tag: cipher.getAuthTag(), contentType });
    return key;
  };

  const readUrl = async (key, expiresIn) => {
    checkKey(key);
    const signingKey = secret('download-signing');
    if (!await DocumentModel.exists({ _id: key })) throw new Error('Verification document not found.');
    const token = jwt.sign({ key }, signingKey, {
      algorithm: 'HS256', issuer: TOKEN_ISSUER, audience: 'rekha-kyc-download', expiresIn,
    });
    const baseUrl = env.BACKEND_PUBLIC_URL || `http://localhost:${env.PORT || 5000}`;
    return new URL('/api/rekha/private-documents/' + encodeURIComponent(token), baseUrl).toString();
  };

  const read = async (token) => {
    const payload = jwt.verify(token, secret('download-signing'), {
      algorithms: ['HS256'], issuer: TOKEN_ISSUER, audience: 'rekha-kyc-download',
    });
    checkKey(payload.key);
    const document = await DocumentModel.findById(payload.key).select('+ciphertext +iv +tag');
    if (!document || !CONTENT_TYPES.has(document.contentType)) throw new Error('Verification document not found.');
    const decipher = crypto.createDecipheriv('aes-256-gcm', secret('document-encryption'), document.iv);
    decipher.setAAD(Buffer.from(payload.key + ':' + document.contentType));
    decipher.setAuthTag(document.tag);
    const buffer = Buffer.concat([decipher.update(document.ciphertext), decipher.final()]);
    return { buffer, contentType: document.contentType };
  };

  const remove = async (key) => {
    checkKey(key);
    secret('document-encryption');
    await DocumentModel.deleteOne({ _id: key });
  };

  return { store, readUrl, read, remove };
};

export const createPrivateDocumentKey = (userId, documentType, uuid, env = process.env) =>
  `${useLocalPrivateStorage(env) ? 'local-rekha-kyc' : 'rekha-kyc'}/${userId}/${documentType.toLowerCase()}-${uuid}`;

export const localRekhaPrivateStorage = createRekhaLocalPrivateStorage();

export const serveLocalRekhaDocument = async (req, res) => {
  try {
    const { buffer, contentType } = await localRekhaPrivateStorage.read(req.params.token);
    res.set({
      'Cache-Control': 'private, no-store',
      'Content-Type': contentType,
      'Content-Disposition': 'attachment',
      'X-Content-Type-Options': 'nosniff',
    });
    return res.send(buffer);
  } catch {
    return res.status(404).json({ message: 'Document not found or download link expired.' });
  }
};
