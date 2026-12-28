import { createReadStream } from 'fs';
import { promises as fs } from 'fs';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { env } from '../config/env.js';

const r2Client = env.mediaStorage === 'r2'
  ? new S3Client({
    region: 'auto',
    endpoint: `https://${env.r2AccountId}.r2.cloudflarestorage.com`,
    forcePathStyle: true,
    credentials: {
      accessKeyId: env.r2AccessKeyId,
      secretAccessKey: env.r2SecretAccessKey,
    },
  })
  : null;

const configuredStorage = env.mediaStorage === 'r2'
  ? {
    mode: 'r2',
    client: r2Client,
    bucket: env.r2BucketName,
    publicBaseUrl: env.r2PublicBaseUrl,
  }
  : { mode: 'local' };

function publicUrl(baseUrl, key) {
  const encodedKey = key.split('/').map(encodeURIComponent).join('/');
  return `${baseUrl.replace(/\/+$/, '')}/${encodedKey}`;
}

async function putMediaObject(file, key, storage) {
  if (storage.mode !== 'r2' || !storage.client || !storage.bucket || !storage.publicBaseUrl) {
    throw new Error('R2 media storage is not configured correctly');
  }

  await storage.client.send(new PutObjectCommand({
    Bucket: storage.bucket,
    Key: key,
    Body: createReadStream(file.path),
    ContentLength: file.size,
    ContentType: file.mimetype,
    CacheControl: 'public, max-age=31536000, immutable',
  }));
  return publicUrl(storage.publicBaseUrl, key);
}

export async function uploadMediaFile(file, storage = configuredStorage) {
  if (storage.mode === 'local') return `/uploads/${encodeURIComponent(file.filename)}`;
  const url = await putMediaObject(file, `uploads/${file.filename}`, storage);
  try {
    await fs.unlink(file.path);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  return url;
}

export async function copyMediaFileToR2(file, storage = configuredStorage) {
  return putMediaObject(file, `uploads/${file.filename}`, storage);
}
