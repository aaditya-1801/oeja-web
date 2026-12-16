import fs from 'node:fs/promises';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  GetBucketPolicyStatusCommand,
  GetPublicAccessBlockCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const readUrlTtlSeconds = (env) => {
  const configuredTtl = Number(env.REKHA_KYC_URL_TTL_SECONDS || 120);
  return Number.isInteger(configuredTtl) && configuredTtl >= 30 && configuredTtl <= 300
    ? configuredTtl
    : 120;
};

const safeResolveLocalKey = (baseDir, key) => {
  const cleanKey = String(key || '').replace(/^\/+/, '');
  if (!cleanKey || cleanKey.includes('..') || cleanKey.includes('\0')) {
    throw new Error('Invalid private document object key.');
  }
  const normalizedBase = path.resolve(baseDir);
  const fullPath = path.resolve(normalizedBase, cleanKey);
  if (!fullPath.startsWith(normalizedBase + path.sep) && fullPath !== normalizedBase) {
    throw new Error('Path traversal rejected for private document key.');
  }
  return fullPath;
};

export const createPrivateObjectStorage = ({
  env = process.env,
  clientFactory = (region) => new S3Client({ region }),
  signUrl = getSignedUrl,
  now = Date.now,
} = {}) => {
  let cachedClient;
  let cachedRegion;
  let privateBucketCheck;
  let privateBucketCheckedAt = 0;
  let privateBucketCheckedName;

  const isLocalDevMode = () => (
    String(env.REKHA_STORAGE_MODE || '').trim().toLowerCase() === 'local'
    && env.NODE_ENV !== 'production'
    && env.APP_ENV !== 'production'
  );

  const getLocalBaseDir = () => path.resolve(env.REKHA_LOCAL_STORAGE_DIR || './storage/rekha-private');

  const getLocalSigningSecret = () => (
    env.REKHA_LOCAL_SIGNING_SECRET
    || env.JWT_SECRET
    || 'oeja-rekha-local-dev-signing-secret'
  );

  const getStorageConfig = () => {
    const region = env.AWS_REGION || env.AWS_DEFAULT_REGION;
    const bucket = env.REKHA_PRIVATE_BUCKET;
    if (!region || !bucket) {
      throw new Error('Private document storage is not configured. Set AWS_REGION and REKHA_PRIVATE_BUCKET.');
    }
    return { region, bucket };
  };

  const getClient = (region) => {
    if (!cachedClient || cachedRegion !== region) {
      cachedClient = clientFactory(region);
      cachedRegion = region;
      privateBucketCheck = null;
      privateBucketCheckedAt = 0;
      privateBucketCheckedName = undefined;
    }
    return cachedClient;
  };

  const ensurePrivateBucket = async (client, bucket) => {
    if (privateBucketCheckedName !== bucket) {
      privateBucketCheck = null;
      privateBucketCheckedAt = 0;
      privateBucketCheckedName = bucket;
    }
    if (privateBucketCheck && now() - privateBucketCheckedAt < 5 * 60 * 1000) {
      return privateBucketCheck;
    }

    privateBucketCheck = (async () => {
      const accessBlock = await client.send(new GetPublicAccessBlockCommand({ Bucket: bucket }));
      const config = accessBlock.PublicAccessBlockConfiguration;
      const allPublicAccessBlocked = Boolean(
        config?.BlockPublicAcls
        && config?.IgnorePublicAcls
        && config?.BlockPublicPolicy
        && config?.RestrictPublicBuckets,
      );
      if (!allPublicAccessBlocked) {
        throw new Error('Rekha document bucket must block all public access.');
      }

      try {
        const policyStatus = await client.send(new GetBucketPolicyStatusCommand({ Bucket: bucket }));
        if (policyStatus.PolicyStatus?.IsPublic) {
          throw new Error('Rekha document bucket has a public access policy.');
        }
      } catch (error) {
        if (error.name !== 'NoSuchBucketPolicy') throw error;
      }
    })();
    privateBucketCheckedAt = now();
    try {
      await privateBucketCheck;
    } catch (error) {
      privateBucketCheck = null;
      privateBucketCheckedAt = 0;
      privateBucketCheckedName = undefined;
      throw error;
    }
  };

  const storePrivateDocument = async ({ key, buffer, contentType }) => {
    if (isLocalDevMode()) {
      const filePath = safeResolveLocalKey(getLocalBaseDir(), key);
      const data = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      await fs.writeFile(filePath, data);
      await fs.writeFile(`${filePath}.meta.json`, JSON.stringify({
        contentType: contentType || 'application/octet-stream',
        size: data.length,
        storedAt: new Date(now()).toISOString(),
      }));
      return key;
    }
    const { bucket, region } = getStorageConfig();
    const client = getClient(region);
    await ensurePrivateBucket(client, bucket);
    await client.send(new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: buffer,
      ContentType: contentType,
      ServerSideEncryption: 'AES256',
    }));
    return key;
  };

  const createPrivateDocumentReadUrl = async (key, { baseUrl } = {}) => {
    if (isLocalDevMode()) {
      safeResolveLocalKey(getLocalBaseDir(), key);
      const expiresIn = readUrlTtlSeconds(env);
      const token = jwt.sign(
        { purpose: 'rekha-private-doc-get', key },
        getLocalSigningSecret(),
        { algorithm: 'HS256', expiresIn, issuer: 'oeja-rekha-private-storage' },
      );
      const publicBase = (
        baseUrl
        || env.BACKEND_PUBLIC_URL
        || `http://localhost:${env.PORT || 5000}`
      ).replace(/\/+$/, '');
      return `${publicBase}/api/rekha/private-documents/${encodeURIComponent(token)}`;
    }
    const { bucket, region } = getStorageConfig();
    const client = getClient(region);
    await ensurePrivateBucket(client, bucket);
    const expiresIn = readUrlTtlSeconds(env);

    return signUrl(
      client,
      new GetObjectCommand({
        Bucket: bucket,
        Key: key,
        ResponseContentDisposition: 'attachment',
      }),
      { expiresIn },
    );
  };

  const readLocalPrivateDocumentByToken = async (token) => {
    if (!isLocalDevMode()) {
      const err = new Error('Local private document storage is disabled.');
      err.status = 404;
      throw err;
    }
    let payload;
    try {
      payload = jwt.verify(token, getLocalSigningSecret(), {
        algorithms: ['HS256'],
        issuer: 'oeja-rekha-private-storage',
      });
    } catch {
      const err = new Error('Private document link is invalid or has expired.');
      err.status = 403;
      throw err;
    }
    if (payload.purpose !== 'rekha-private-doc-get' || typeof payload.key !== 'string') {
      const err = new Error('Invalid private document token.');
      err.status = 403;
      throw err;
    }
    const filePath = safeResolveLocalKey(getLocalBaseDir(), payload.key);
    let buffer;
    try {
      buffer = await fs.readFile(filePath);
    } catch (error) {
      if (error.code === 'ENOENT') {
        const err = new Error('Private document not found.');
        err.status = 404;
        throw err;
      }
      throw error;
    }
    let contentType = 'application/octet-stream';
    try {
      const meta = JSON.parse(await fs.readFile(`${filePath}.meta.json`, 'utf8'));
      if (meta?.contentType) contentType = meta.contentType;
    } catch {
      // Optional sidecar metadata
    }
    return { buffer, contentType, key: payload.key };
  };

  const deletePrivateDocument = async (key) => {
    if (isLocalDevMode()) {
      const filePath = safeResolveLocalKey(getLocalBaseDir(), key);
      await Promise.all([
        fs.unlink(filePath).catch((err) => { if (err.code !== 'ENOENT') throw err; }),
        fs.unlink(`${filePath}.meta.json`).catch((err) => { if (err.code !== 'ENOENT') throw err; }),
      ]);
      return;
    }
    const { bucket, region } = getStorageConfig();
    const client = getClient(region);
    await ensurePrivateBucket(client, bucket);
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  };

  return {
    storePrivateDocument,
    createPrivateDocumentReadUrl,
    readLocalPrivateDocumentByToken,
    deletePrivateDocument,
    getKycReadUrlTtlSeconds: () => readUrlTtlSeconds(env),
  };
};

const defaultStorage = createPrivateObjectStorage();

export const storePrivateDocument = (...args) => defaultStorage.storePrivateDocument(...args);
export const createPrivateDocumentReadUrl = (...args) => defaultStorage.createPrivateDocumentReadUrl(...args);
export const readLocalPrivateDocumentByToken = (...args) => defaultStorage.readLocalPrivateDocumentByToken(...args);
export const deletePrivateDocument = (...args) => defaultStorage.deletePrivateDocument(...args);
export const getKycReadUrlTtlSeconds = () => defaultStorage.getKycReadUrlTtlSeconds();
