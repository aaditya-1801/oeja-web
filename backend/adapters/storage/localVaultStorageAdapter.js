import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

const DEFAULT_LOCAL_VAULT_DIR = path.resolve(
  process.env.VAULT_LOCAL_STORAGE_DIR || './storage/vault-private'
);

const getSigningSecret = () =>
  process.env.VAULT_LOCAL_SIGNING_SECRET ||
  process.env.JWT_SECRET ||
  'oeja-vault-local-dev-secret';

const getApiBaseUrl = () => {
  const configured = (
    process.env.VAULT_PUBLIC_API_URL ||
    process.env.BACKEND_PUBLIC_URL ||
    `http://localhost:${process.env.PORT || 5000}`
  ).replace(/\/+$/, '');
  return configured;
};

const safeResolveKey = (baseDir, key) => {
  const cleanKey = String(key || '').replace(/^\/+/, '');
  if (!cleanKey || cleanKey.includes('..') || cleanKey.includes('\0')) {
    throw new Error('Invalid object key');
  }
  const fullPath = path.resolve(baseDir, cleanKey);
  const normalizedBase = path.resolve(baseDir);
  if (!fullPath.startsWith(normalizedBase + path.sep) && fullPath !== normalizedBase) {
    throw new Error('Path traversal rejected');
  }
  return fullPath;
};

export class LocalVaultStorageAdapter {
  constructor(baseDir = DEFAULT_LOCAL_VAULT_DIR) {
    this.baseDir = path.resolve(baseDir);
  }

  get backendName() {
    return 'local';
  }

  async checkConnection() {
    await fs.mkdir(this.baseDir, { recursive: true });
    return true;
  }

  #metaPath(filePath) {
    return `${filePath}.meta.json`;
  }

  async putObject(key, body, contentType = 'application/octet-stream') {
    if (!key || !body) {
      throw new Error('Object key and file body are required');
    }
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
    const filePath = safeResolveKey(this.baseDir, key);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, buf);
    const etag = crypto.createHash('md5').update(buf).digest('hex');
    await fs.writeFile(
      this.#metaPath(filePath),
      JSON.stringify({
        contentType,
        contentLength: buf.length,
        etag,
        storedAt: new Date().toISOString(),
      })
    );
    return key;
  }

  async putUrl(key, contentType, ttl = 300) {
    const safeTtl = Math.min(Number(ttl) || 300, 300);
    const token = jwt.sign(
      {
        purpose: 'vault-local-put',
        key,
        contentType,
      },
      getSigningSecret(),
      {
        algorithm: 'HS256',
        expiresIn: safeTtl,
        issuer: 'oeja-vault-storage',
      }
    );
    return `${getApiBaseUrl()}/api/vault/local-object/${encodeURIComponent(token)}`;
  }

  async getUrl(key, ttl = 300, options = {}) {
    const safeTtl = Math.min(Number(ttl) || 300, 300);
    const token = jwt.sign(
      {
        purpose: 'vault-local-get',
        key,
        inline: Boolean(options.inline),
        filename: options.filename || '',
      },
      getSigningSecret(),
      {
        algorithm: 'HS256',
        expiresIn: safeTtl,
        issuer: 'oeja-vault-storage',
      }
    );
    return `${getApiBaseUrl()}/api/vault/local-object/${encodeURIComponent(token)}`;
  }

  verifySignedToken(token, expectedPurpose) {
    const payload = jwt.verify(token, getSigningSecret(), {
      algorithms: ['HS256'],
      issuer: 'oeja-vault-storage',
    });
    if (expectedPurpose && payload.purpose !== expectedPurpose) {
      throw new Error('Invalid storage token purpose');
    }
    return payload;
  }

  async getObjectBuffer(key, { maxBytes = 15 * 1024 * 1024 } = {}) {
    const filePath = safeResolveKey(this.baseDir, key);
    const stat = await fs.stat(filePath);
    if (stat.size > maxBytes) {
      throw new Error(`Object exceeds maximum read limit of ${maxBytes} bytes`);
    }
    const buffer = await fs.readFile(filePath);
    let contentType = 'application/octet-stream';
    try {
      const meta = JSON.parse(await fs.readFile(this.#metaPath(filePath), 'utf8'));
      if (meta.contentType) contentType = meta.contentType;
    } catch {
      // meta optional
    }
    return {
      buffer,
      contentType,
      contentLength: buffer.length,
    };
  }

  async headObject(key) {
    try {
      const filePath = safeResolveKey(this.baseDir, key);
      const stat = await fs.stat(filePath);
      let meta = {};
      try {
        meta = JSON.parse(await fs.readFile(this.#metaPath(filePath), 'utf8'));
      } catch {
        // fallback if metadata missing
      }
      return {
        exists: true,
        contentType: meta.contentType || 'application/octet-stream',
        contentLength: stat.size,
        etag: meta.etag || '',
      };
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }

  async deleteObject(key) {
    const filePath = safeResolveKey(this.baseDir, key);
    await fs.unlink(filePath).catch((err) => {
      if (err.code !== 'ENOENT') throw err;
    });
    await fs.unlink(this.#metaPath(filePath)).catch(() => {});
    return true;
  }
}
