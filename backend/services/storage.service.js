import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';

const BUCKETS = {
  UPLOADS: 'oeja-uploads',
  VAULT: 'oeja-vault',
  ARCHIVE: 'oeja-archive',
  RESEARCH: 'oeja-research',
};

const BASE_DIR = path.resolve(process.env.STORAGE_LOCAL_DIR || './storage');

// Ensure bucket directories exist
Object.values(BUCKETS).forEach((bucket) => {
  const bucketDir = path.join(BASE_DIR, bucket);
  if (!fs.existsSync(bucketDir)) {
    fs.mkdirSync(bucketDir, { recursive: true });
  }
});

const getSecretKey = () => process.env.JWT_SECRET || 'oeja-storage-secret-key-default-2026';

/**
 * Storage Adapter supporting Local Filesystem with Signed URLs and MinIO/S3 capability.
 */
class StorageService {
  constructor() {
    this.buckets = BUCKETS;
    this.baseDir = BASE_DIR;
  }

  getBucketPath(bucket) {
    return path.join(this.baseDir, bucket);
  }

  getFilePath(bucket, fileKey) {
    // Prevent directory traversal attacks
    const safeKey = path.normalize(fileKey).replace(/^(\.\.[\/\\])+/, '');
    return path.join(this.baseDir, bucket, safeKey);
  }

  async saveFile(bucket, relativeKey, buffer) {
    const destPath = this.getFilePath(bucket, relativeKey);
    const destDir = path.dirname(destPath);
    if (!fs.existsSync(destDir)) {
      fs.mkdirSync(destDir, { recursive: true });
    }
    await fs.promises.writeFile(destPath, buffer);
    return relativeKey;
  }

  async readFile(bucket, relativeKey) {
    const filePath = this.getFilePath(bucket, relativeKey);
    if (!fs.existsSync(filePath)) {
      throw new Error(`File not found: ${bucket}/${relativeKey}`);
    }
    return await fs.promises.readFile(filePath);
  }

  async exists(bucket, relativeKey) {
    const filePath = this.getFilePath(bucket, relativeKey);
    return fs.existsSync(filePath);
  }

  async copyFile(srcBucket, srcKey, destBucket, destKey) {
    const srcPath = this.getFilePath(srcBucket, srcKey);
    const destPath = this.getFilePath(destBucket, destKey);
    const destDir = path.dirname(destPath);
    if (!fs.existsSync(destDir)) {
      fs.mkdirSync(destDir, { recursive: true });
    }
    await fs.promises.copyFile(srcPath, destPath);
    return destKey;
  }

  async deleteFile(bucket, relativeKey) {
    const filePath = this.getFilePath(bucket, relativeKey);
    if (fs.existsSync(filePath)) {
      await fs.promises.unlink(filePath);
    }
  }

  /**
   * Generates a signed URL token for short-lived access
   * @param {string} bucket
   * @param {string} fileKey
   * @param {number} expiryMinutes (5 for client, 15 for AI)
   * @param {string} role ('client' | 'ai-service' | 'radiologist')
   */
  generateSignedUrl(bucket, fileKey, expiryMinutes = 5, role = 'client') {
    const token = jwt.sign(
      {
        bucket,
        fileKey,
        role,
        exp: Math.floor(Date.now() / 1000) + expiryMinutes * 60,
      },
      getSecretKey()
    );

    // Return the accessible API route
    return `/api/scan/storage/file/${token}`;
  }

  /**
   * Verifies the signed URL token
   */
  verifySignedToken(token) {
    try {
      const decoded = jwt.verify(token, getSecretKey());
      return { valid: true, ...decoded };
    } catch (err) {
      return { valid: false, error: err.message };
    }
  }

  computeHash(buffer) {
    return crypto.createHash('sha256').update(buffer).digest('hex');
  }
}

const storageService = new StorageService();
export default storageService;
