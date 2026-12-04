import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const sanitizeFilename = (name = 'record') =>
  String(name)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 120) || 'record';

export class S3StorageAdapter {
  #client = null;
  #bucket = null;

  get backendName() {
    return 's3';
  }

  isConfigured() {
    return Boolean(
      process.env.MINIO_ENDPOINT &&
        process.env.MINIO_BUCKET &&
        process.env.MINIO_ACCESS_KEY &&
        process.env.MINIO_SECRET_KEY
    );
  }

  #getConfig() {
    if (this.#client && this.#bucket) {
      return { client: this.#client, bucket: this.#bucket };
    }

    const endpoint = process.env.MINIO_ENDPOINT;
    const bucket = process.env.MINIO_BUCKET;

    if (
      !endpoint ||
      !bucket ||
      !process.env.MINIO_ACCESS_KEY ||
      !process.env.MINIO_SECRET_KEY
    ) {
      throw new Error('MinIO environment variables are missing');
    }

    this.#bucket = bucket;
    this.#client = new S3Client({
      endpoint,
      region: process.env.MINIO_REGION || 'ap-south-1',
      forcePathStyle: true,
      credentials: {
        accessKeyId: process.env.MINIO_ACCESS_KEY,
        secretAccessKey: process.env.MINIO_SECRET_KEY,
      },
    });

    return { client: this.#client, bucket: this.#bucket };
  }

  #sseParams() {
    const sse = (process.env.VAULT_STORAGE_SSE || '').trim();
    if (!sse || sse.toLowerCase() === 'none') return {};
    return { ServerSideEncryption: sse };
  }

  async checkConnection() {
    const { client, bucket } = this.#getConfig();
    await client.send(new HeadBucketCommand({ Bucket: bucket }));
    return true;
  }

  async putObject(key, body, contentType) {
    const { client, bucket } = this.#getConfig();

    if (!key || !body) {
      throw new Error('Object key and file body are required');
    }

    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: body,
        ContentType: contentType || 'application/octet-stream',
        ...this.#sseParams(),
      })
    );

    return key;
  }

  async putUrl(key, contentType, ttl = 300) {
    const { client, bucket } = this.#getConfig();

    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      ContentType: contentType,
      ...this.#sseParams(),
    });

    return getSignedUrl(client, command, {
      expiresIn: Math.min(Number(ttl) || 300, 300),
    });
  }

  async getUrl(key, ttl = 300, options = {}) {
    const { client, bucket } = this.#getConfig();
    const safeTtl = Math.min(Number(ttl) || 300, 300);
    const dispositionType = options.inline ? 'inline' : 'attachment';
    const disposition = options.filename
      ? `${dispositionType}; filename="${sanitizeFilename(options.filename)}"`
      : dispositionType;

    const command = new GetObjectCommand({
      Bucket: bucket,
      Key: key,
      ResponseContentDisposition: disposition,
      ...(options.contentType ? { ResponseContentType: options.contentType } : {}),
    });

    return getSignedUrl(client, command, {
      expiresIn: safeTtl,
    });
  }

  async getObjectBuffer(key, { maxBytes = 15 * 1024 * 1024 } = {}) {
    const { client, bucket } = this.#getConfig();
    const res = await client.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: key,
      })
    );

    const chunks = [];
    let total = 0;
    for await (const chunk of res.Body) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        throw new Error(`Object exceeds maximum read limit of ${maxBytes} bytes`);
      }
      chunks.push(buf);
    }

    return {
      buffer: Buffer.concat(chunks),
      contentType: res.ContentType || 'application/octet-stream',
      contentLength: total,
    };
  }

  async headObject(key) {
    const { client, bucket } = this.#getConfig();

    try {
      const result = await client.send(
        new HeadObjectCommand({
          Bucket: bucket,
          Key: key,
        })
      );

      return {
        exists: true,
        contentType: result.ContentType,
        contentLength: result.ContentLength,
        etag: result.ETag,
      };
    } catch (error) {
      if (
        error.name === 'NotFound' ||
        error.name === 'NoSuchKey' ||
        error.$metadata?.httpStatusCode === 404
      ) {
        return null;
      }

      throw error;
    }
  }

  async deleteObject(key) {
    const { client, bucket } = this.#getConfig();

    await client.send(
      new DeleteObjectCommand({
        Bucket: bucket,
        Key: key,
      })
    );

    return true;
  }
}
