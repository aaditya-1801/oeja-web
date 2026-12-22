import {
  DeleteObjectCommand,
  GetObjectCommand,
  GetBucketPolicyStatusCommand,
  GetPublicAccessBlockCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createRekhaLocalPrivateStorage, isLocalPrivateDocumentKey } from './rekhaLocalPrivateStorage.service.js';

const readUrlTtlSeconds = (env) => {
  const configuredTtl = Number(env.REKHA_KYC_URL_TTL_SECONDS || 120);
  return Number.isInteger(configuredTtl) && configuredTtl >= 30 && configuredTtl <= 300
    ? configuredTtl
    : 120;
};

export const createPrivateObjectStorage = ({
  env = process.env,
  clientFactory = (region) => new S3Client({ region }),
  signUrl = getSignedUrl,
  now = Date.now,
  localStorage = createRekhaLocalPrivateStorage({ env }),
} = {}) => {
  let cachedClient;
  let cachedRegion;
  let privateBucketCheck;
  let privateBucketCheckedAt = 0;
  let privateBucketCheckedName;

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
    if (isLocalPrivateDocumentKey(key)) return localStorage.store({ key, buffer, contentType });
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

  const createPrivateDocumentReadUrl = async (key) => {
    if (isLocalPrivateDocumentKey(key)) return localStorage.readUrl(key, readUrlTtlSeconds(env));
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

  const deletePrivateDocument = async (key) => {
    if (isLocalPrivateDocumentKey(key)) return localStorage.remove(key);
    const { bucket, region } = getStorageConfig();
    const client = getClient(region);
    await ensurePrivateBucket(client, bucket);
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  };

  return {
    storePrivateDocument,
    createPrivateDocumentReadUrl,
    deletePrivateDocument,
    getKycReadUrlTtlSeconds: () => readUrlTtlSeconds(env),
  };
};

const defaultStorage = createPrivateObjectStorage();

export const storePrivateDocument = (...args) => defaultStorage.storePrivateDocument(...args);
export const createPrivateDocumentReadUrl = (...args) => defaultStorage.createPrivateDocumentReadUrl(...args);
export const deletePrivateDocument = (...args) => defaultStorage.deletePrivateDocument(...args);
export const getKycReadUrlTtlSeconds = () => defaultStorage.getKycReadUrlTtlSeconds();
