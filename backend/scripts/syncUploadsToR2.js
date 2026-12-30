#!/usr/bin/env node
/**
 * Copy existing local /uploads files into Cloudflare R2 so previously uploaded
 * URLs continue to resolve after moving to persistent media storage. Existing
 * /uploads/<file> URLs stay compatible via the local-first redirect in server.js.
 *
 * Usage (from repo root or backend/):
 *   node backend/scripts/syncUploadsToR2.js --dry-run
 *   node backend/scripts/syncUploadsToR2.js
 *
 * R2 credentials are read from backend/.env OR from the shell environment:
 *   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY,
 *   R2_BUCKET_NAME, R2_PUBLIC_BASE_URL
 * Optional: MEDIA_UPLOADS_DIR to override the source directory (default backend/uploads).
 */
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.resolve(scriptsDir, '..');
// Always read backend/.env (even when invoked from the repository root);
// existing process.env values still take precedence.
dotenv.config({ path: path.join(backendDir, '.env') });
dotenv.config();

const { env } = await import('../src/config/env.js');
const { copyMediaFileToR2, createR2StorageFromEnv } = await import('../src/services/mediaStorage.js');

const MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
};

function mimetypeFor(filename) {
  return MIME_BY_EXT[path.extname(filename).toLowerCase()] || 'application/octet-stream';
}

async function run() {
  const dryRun = process.argv.includes('--dry-run');
  const { missing, storage } = createR2StorageFromEnv();
  if (missing.length) {
    console.error(`Cannot sync to R2: missing ${missing.join(', ')}.`);
    console.error('Add these values to backend/.env or export them in your shell, then run this command again.');
    process.exitCode = 1;
    return;
  }

  const dir = process.env.MEDIA_UPLOADS_DIR
    ? path.resolve(process.env.MEDIA_UPLOADS_DIR)
    : path.join(backendDir, 'uploads');
  if (!fs.existsSync(dir)) {
    console.log(`No local uploads directory found at ${dir}; nothing to sync.`);
    return;
  }
  const files = fs.readdirSync(dir)
    .filter(f => /^[A-Za-z0-9._-]+$/.test(f) && fs.statSync(path.join(dir, f)).isFile())
    .sort();
  if (!files.length) {
    console.log(`No local upload files found in ${dir}; nothing to sync.`);
    return;
  }

  console.log(`${dryRun ? '[dry-run] ' : ''}Source: ${dir}`);
  console.log(`${dryRun ? '[dry-run] ' : ''}Target bucket: ${env.r2BucketName} (${env.r2PublicBaseUrl})`);
  let synced = 0;
  for (const file of files) {
    const filePath = path.join(dir, file);
    const mimetype = mimetypeFor(file);
    if (dryRun) {
      console.log(`[dry-run] would upload ${file} (${fs.statSync(filePath).size} bytes, ${mimetype}) -> ${env.r2PublicBaseUrl}/uploads/${encodeURIComponent(file)}`);
      synced++;
      continue;
    }
    await copyMediaFileToR2({
      path: filePath,
      size: fs.statSync(filePath).size,
      mimetype,
      filename: file,
    }, storage);
    console.log(`Uploaded ${file} -> ${env.r2PublicBaseUrl}/uploads/${encodeURIComponent(file)}`);
    synced++;
  }
  console.log(dryRun
    ? `[dry-run] ${synced}/${files.length} local upload(s) would be synced to R2.`
    : `Synced ${synced}/${files.length} local upload(s) to R2.`);
}

run().catch(err => { console.error(err); process.exit(1); });
