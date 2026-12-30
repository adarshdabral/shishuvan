import { createReadStream } from 'fs';
import { promises as fs } from 'fs';
import path from 'path';
import { randomBytes } from 'crypto';
import { DeleteObjectCommand, PutObjectCommand, HeadObjectCommand, S3Client } from '@aws-sdk/client-s3';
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
  : { mode: 'local', dir: env.uploadsDir };

function publicUrl(baseUrl, key) {
  const encodedKey = key.split('/').map(encodeURIComponent).join('/');
  return `${baseUrl.replace(/\/+$/, '')}/${encodedKey}`;
}

function safeUploadFilename(value) {
  let filename;
  try { filename = decodeURIComponent(value); } catch { return null; }
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(filename) ? filename : null;
}

export function getMediaObjectReference(value, storage = configuredStorage) {
  const url = String(value || '').trim();
  if (!url) return null;

  let filename = null;
  let legacyRelative = false;
  const relative = /^\/uploads\/([^/]+)$/.exec(url);
  if (relative) {
    filename = safeUploadFilename(relative[1]);
    legacyRelative = true;
  } else if (storage.mode === 'r2' && storage.publicBaseUrl) {
    try {
      const candidate = new URL(url);
      const base = new URL(storage.publicBaseUrl);
      const basePath = base.pathname.replace(/\/+$/, '');
      const prefix = `${basePath}/uploads/`;
      if (candidate.origin === base.origin && !candidate.search && !candidate.hash &&
        !candidate.username && !candidate.password && candidate.pathname.startsWith(prefix)) {
        const segment = candidate.pathname.slice(prefix.length);
        if (segment && !segment.includes('/')) filename = safeUploadFilename(segment);
      }
    } catch { return null; }
  }
  if (!filename) return null;

  const key = `uploads/${filename}`;
  const aliases = new Set([url, `/uploads/${encodeURIComponent(filename)}`]);
  if (storage.mode === 'r2' && storage.publicBaseUrl) aliases.add(publicUrl(storage.publicBaseUrl, key));
  return {
    filename,
    key,
    identity: `${storage.mode}:${key}`,
    mode: storage.mode,
    legacyRelative,
    aliases: [...aliases],
  };
}

async function removeLocalUpload(filename, dir) {
  try {
    await fs.unlink(path.join(dir, filename));
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
}

export async function deleteMediaFile(url, storage = configuredStorage) {
  const reference = getMediaObjectReference(url, storage);
  if (!reference) return false;

  if (storage.mode === 'local') {
    await removeLocalUpload(reference.filename, storage.dir || env.uploadsDir);
    return true;
  }

  if (!storage.client || !storage.bucket) {
    throw new Error('R2 media storage is not configured correctly');
  }
  await storage.client.send(new DeleteObjectCommand({
    Bucket: storage.bucket,
    Key: reference.key,
  }));
  if (reference.legacyRelative) await removeLocalUpload(reference.filename, storage.dir || env.uploadsDir);
  return true;
}

export async function ensureMediaDir(dir = env.uploadsDir) {
  await fs.mkdir(dir, { recursive: true });
  await fs.access(dir, fs.constants.W_OK | fs.constants.R_OK);
  return dir;
}

/** Durable local write: temp file + fsync + atomic rename so a restart or
 *  crash can never leave a partially written public asset. */
async function putMediaLocal(file, dir) {
  await ensureMediaDir(dir);
  const safeName = /^[A-Za-z0-9._-]+$/.test(file.filename)
    ? file.filename
    : `${Date.now()}-${randomBytes(8).toString('hex')}.bin`;
  const finalPath = path.join(dir, safeName);
  const tempPath = path.join(dir, `.${safeName}.${randomBytes(6).toString('hex')}.tmp`);
  const handle = await fs.open(tempPath, 'wx', 0o644);
  try {
    await handle.writeFile(await fs.readFile(file.path));
    await handle.sync();
    await handle.close();
    await fs.rename(tempPath, finalPath);
  } catch (error) {
    await handle.close().catch(() => {});
    await fs.unlink(tempPath).catch(() => {});
    throw error;
  }
  return `/uploads/${encodeURIComponent(safeName)}`;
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
  if (storage.mode === 'local') return putMediaLocal(file, storage.dir || env.uploadsDir);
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

// Build an explicit R2 storage target from env regardless of the active
// MEDIA_STORAGE mode (used by the local -> R2 migration script).
export function createR2StorageFromEnv() {
  const missing = [
    ['R2_ACCOUNT_ID', env.r2AccountId],
    ['R2_ACCESS_KEY_ID', env.r2AccessKeyId],
    ['R2_SECRET_ACCESS_KEY', env.r2SecretAccessKey],
    ['R2_BUCKET_NAME', env.r2BucketName],
    ['R2_PUBLIC_BASE_URL', env.r2PublicBaseUrl],
  ].filter(([, value]) => !value).map(([key]) => key);
  if (missing.length) return { missing, storage: null };
  return {
    missing: [],
    storage: {
      mode: 'r2',
      client: new S3Client({
        region: 'auto',
        endpoint: `https://${env.r2AccountId}.r2.cloudflarestorage.com`,
        forcePathStyle: true,
        credentials: {
          accessKeyId: env.r2AccessKeyId,
          secretAccessKey: env.r2SecretAccessKey,
        },
      }),
      bucket: env.r2BucketName,
      publicBaseUrl: env.r2PublicBaseUrl,
    },
  };
}

export async function mediaObjectExists(filename, storage = configuredStorage) {
  if (storage.mode !== 'r2' || !storage.client || !storage.bucket) return false;
  try {
    await storage.client.send(new HeadObjectCommand({ Bucket: storage.bucket, Key: `uploads/${filename}` }));
    return true;
  } catch {
    return false;
  }
}
