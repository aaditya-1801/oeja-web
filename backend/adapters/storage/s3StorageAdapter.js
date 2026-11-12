
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  CreateBucketCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';


import {
  getSignedUrl,
} from '@aws-sdk/s3-request-presigner';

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

const client = new S3Client({
  endpoint,
  region: process.env.MINIO_REGION || 'us-east-1',
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.MINIO_ACCESS_KEY,
    secretAccessKey: process.env.MINIO_SECRET_KEY,
  },
});

export class S3StorageAdapter {
  async checkConnection() {
    await client.send(new HeadBucketCommand({ Bucket: bucket }));
    return true;
  }

  async putUrl(key, contentType, ttl = 300) {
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
    const command = new GetObjectCommand({
      Bucket: bucket,
      Key: key,
    });

    return getSignedUrl(client, command, {
      expiresIn: ttl,
    });
  }


async headObject(key) {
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
    // Object does not exist
    if (
      error.name === 'NotFound' ||
      error.name === 'NoSuchKey' ||
      error.$metadata?.httpStatusCode === 404
    ) {
      return null;
    }

    // Do not hide other errors, such as permission failures
    throw error;
  }
}

async deleteObject(key) {
  await client.send(
    new DeleteObjectCommand({
      Bucket: bucket,
      Key: key,
    })
  );

  return true;
}


}
