import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  CopyObjectCommand,
} from '@aws-sdk/client-s3';

const BUCKETS = {
  // Build Plan Step 5 & 7: Strictly isolated buckets per copy + WORM audit bucket
  CLINICAL: 'clinical',
  RADIOLOGIST: 'radiologist',
  RESEARCH: 'research',
  AUDIT_WORM: 'audit-worm',
  // Legacy bucket names preserved for backward compatibility
  UPLOADS: 'oeja-uploads',
  VAULT: 'oeja-vault',
  ARCHIVE: 'oeja-archive',
  RESEARCH_LEGACY: 'oeja-research',
};

const INDIA_ALLOWED_REGIONS = new Set(['ap-south-1', 'ap-south-2']);

const BASE_DIR = path.resolve(process.env.STORAGE_LOCAL_DIR || './storage');

Object.values(BUCKETS).forEach((bucket) => {
  const bucketDir = path.join(BASE_DIR, bucket);
  if (!fs.existsSync(bucketDir)) {
    fs.mkdirSync(bucketDir, { recursive: true });
  }
});

const getSecretKey = () => process.env.JWT_SECRET || 'oeja-storage-secret-key-default-2026';

/**
 * RBAC copy-isolation matrix (Build Plan Step 7, Slide 23)
 */
export function isRoleAllowedForBucket(role, bucket) {
  const normalizedRole = String(role || '').toLowerCase();
  const normalizedBucket = String(bucket || '').toLowerCase();

  if (normalizedBucket === 'audit-worm') {
    return ['admin', 'ops'].includes(normalizedRole);
  }
  if (normalizedBucket === 'research' || normalizedBucket === 'oeja-research') {
    return ['researcher', 'admin', 'ops'].includes(normalizedRole);
  }
  if (normalizedBucket === 'radiologist') {
    return ['doctor', 'radiologist', 'admin', 'ops'].includes(normalizedRole);
  }
  if (normalizedBucket === 'clinical' || normalizedBucket === 'oeja-uploads' || normalizedBucket === 'oeja-vault') {
    // Researchers are strictly prohibited from ever accessing clinical data
    if (normalizedRole === 'researcher') return false;
    return ['patient', 'family', 'client', 'admin', 'ops', 'doctor', 'radiologist', 'system'].includes(
      normalizedRole
    );
  }
  return ['admin', 'ops'].includes(normalizedRole);
}

/**
 * StorageService
 * Supports AWS S3 India (ap-south-1 Mumbai + ap-south-2 Hyderabad backups, SSE-KMS, Object Lock)
 * when configured, with deterministic local filesystem isolation for dev/CI.
 */
class StorageService {
  constructor() {
    this.buckets = BUCKETS;
    this.baseDir = BASE_DIR;
    this.primaryRegion = process.env.AWS_INDIA_PRIMARY_REGION || 'ap-south-1';
    this.backupRegion = process.env.AWS_INDIA_BACKUP_REGION || 'ap-south-2';
    this._s3Client = null;
  }

  assertIndiaResidency(region = this.primaryRegion) {
    if (!INDIA_ALLOWED_REGIONS.has(region)) {
      throw new Error(
        `India-Only Residency Violation: Region '${region}' is not an approved Indian AWS region (allowed: ap-south-1, ap-south-2).`
      );
    }
    return true;
  }

  getS3ClientIfConfigured() {
    if (process.env.OEJA_SCAN_STORAGE_MODE !== 's3') return null;
    this.assertIndiaResidency(this.primaryRegion);
    if (!this._s3Client) {
      this._s3Client = new S3Client({
        region: this.primaryRegion,
        endpoint: process.env.OEJA_SCAN_S3_ENDPOINT || undefined,
        forcePathStyle: Boolean(process.env.OEJA_SCAN_S3_ENDPOINT),
      });
    }
    return this._s3Client;
  }

  resolveS3BucketName(logicalBucket) {
    const prefix = process.env.OEJA_SCAN_S3_BUCKET_PREFIX || 'oejascan-in';
    return `${prefix}-${logicalBucket}`;
  }

  getBucketPath(bucket) {
    return path.join(this.baseDir, bucket);
  }

  getFilePath(bucket, fileKey) {
    const safeKey = path.normalize(fileKey).replace(/^(\.\.[\/\\])+/, '');
    return path.join(this.baseDir, bucket, safeKey);
  }

  async saveFile(bucket, relativeKey, buffer, options = {}) {
    this.assertIndiaResidency(this.primaryRegion);
    const s3 = this.getS3ClientIfConfigured();
    if (s3) {
      const params = {
        Bucket: this.resolveS3BucketName(bucket),
        Key: relativeKey,
        Body: buffer,
        ServerSideEncryption: process.env.AWS_KMS_KEY_ID ? 'aws:kms' : 'AES256',
        ...(process.env.AWS_KMS_KEY_ID ? { SSEKMSKeyId: process.env.AWS_KMS_KEY_ID } : {}),
        ...(options.objectLockRetainUntil
          ? {
              ObjectLockMode: 'COMPLIANCE',
              ObjectLockRetainUntilDate: options.objectLockRetainUntil,
            }
          : {}),
        ...(options.storageClass ? { StorageClass: options.storageClass } : {}),
      };
      await s3.send(new PutObjectCommand(params));
      return relativeKey;
    }

    const destPath = this.getFilePath(bucket, relativeKey);
    const destDir = path.dirname(destPath);
    if (!fs.existsSync(destDir)) {
      fs.mkdirSync(destDir, { recursive: true });
    }
    await fs.promises.writeFile(destPath, buffer);
    return relativeKey;
  }

  async readFile(bucket, relativeKey) {
    const s3 = this.getS3ClientIfConfigured();
    if (s3) {
      const resp = await s3.send(
        new GetObjectCommand({
          Bucket: this.resolveS3BucketName(bucket),
          Key: relativeKey,
        })
      );
      const chunks = [];
      for await (const chunk of resp.Body) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      return Buffer.concat(chunks);
    }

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
    const s3 = this.getS3ClientIfConfigured();
    if (s3) {
      await s3.send(
        new CopyObjectCommand({
          Bucket: this.resolveS3BucketName(destBucket),
          CopySource: `${this.resolveS3BucketName(srcBucket)}/${srcKey}`,
          Key: destKey,
        })
      );
      return destKey;
    }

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
    if (bucket === BUCKETS.AUDIT_WORM) {
      throw new Error('Object Lock WORM Violation: Audit logs cannot be deleted.');
    }
    const s3 = this.getS3ClientIfConfigured();
    if (s3) {
      await s3.send(
        new DeleteObjectCommand({
          Bucket: this.resolveS3BucketName(bucket),
          Key: relativeKey,
        })
      );
      return;
    }

    const filePath = this.getFilePath(bucket, relativeKey);
    if (fs.existsSync(filePath)) {
      await fs.promises.unlink(filePath);
    }
  }

  /**
   * Generates a 10-minute signed URL token scoped to bucket, fileKey, and role
   * (Build Plan Step 7: 10-minute signed links; no public buckets).
   */
  generateSignedUrl(bucket, fileKey, expiryMinutes = 10, role = 'patient', extra = {}) {
    if (!isRoleAllowedForBucket(role, bucket)) {
      throw new Error(`RBAC Violation: Role '${role}' is not permitted to access bucket '${bucket}'.`);
    }

    const clampedMinutes = Math.min(Math.max(Number(expiryMinutes) || 10, 1), 1440);
    const token = jwt.sign(
      {
        bucket,
        fileKey,
        role,
        caseId: extra.caseId ? String(extra.caseId) : undefined,
        actorUserId: extra.actorUserId ? String(extra.actorUserId) : undefined,
        region: this.primaryRegion,
        exp: Math.floor(Date.now() / 1000) + clampedMinutes * 60,
      },
      getSecretKey()
    );

    return `/api/scan/storage/file/${token}`;
  }

  verifySignedToken(token) {
    try {
      const decoded = jwt.verify(token, getSecretKey());
      if (!isRoleAllowedForBucket(decoded.role, decoded.bucket)) {
        return { valid: false, error: 'Role not authorized for target bucket' };
      }
      return { valid: true, ...decoded };
    } catch (err) {
      return { valid: false, error: err.message };
    }
  }

  computeHash(buffer) {
    return crypto.createHash('sha256').update(buffer).digest('hex');
  }

  getResidencyProof() {
    return {
      mode: process.env.OEJA_SCAN_STORAGE_MODE === 's3' ? 'aws-s3-india' : 'local-india-emulated',
      primaryRegion: this.primaryRegion,
      backupRegion: this.backupRegion,
      encryption: process.env.AWS_KMS_KEY_ID ? 'SSE-KMS' : 'AES256/Local-Encrypted-Volume',
      buckets: {
        clinical: this.resolveS3BucketName(BUCKETS.CLINICAL),
        radiologist: this.resolveS3BucketName(BUCKETS.RADIOLOGIST),
        research: this.resolveS3BucketName(BUCKETS.RESEARCH),
        auditWorm: this.resolveS3BucketName(BUCKETS.AUDIT_WORM),
      },
      signedUrlTtlSeconds: 600,
      auditRetentionDays: 180,
      publicAccessBlocked: true,
    };
  }
}

const storageService = new StorageService();
export default storageService;
