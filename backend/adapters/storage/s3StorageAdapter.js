
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';

import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export class S3StorageAdapter {
  #client = null;
  #bucket = null;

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
      region: process.env.MINIO_REGION || 'us-east-1',
      forcePathStyle: true,
      credentials: {
        accessKeyId: process.env.MINIO_ACCESS_KEY,
        secretAccessKey: process.env.MINIO_SECRET_KEY,
      },
    });

    return { client: this.#client, bucket: this.#bucket };
  }

  async checkConnection() {
    const { client, bucket } = this.#getConfig();
    await client.send(new HeadBucketCommand({ Bucket: bucket }));
    return true;
  }

  // Upload an existing file buffer directly to MinIO.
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
    });

        return getSignedUrl(client, command, {
            expiresIn: ttl,
        });
    }

  async getUrl(key, ttl = 300) {
    const { client, bucket } = this.#getConfig();

    const command = new GetObjectCommand({
      Bucket: bucket,
      Key: key,
    });

    return getSignedUrl(client, command, {
      expiresIn: ttl,
    });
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
