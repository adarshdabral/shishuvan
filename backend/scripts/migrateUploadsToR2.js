import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../src/config/env.js';
import { copyMediaFileToR2 } from '../src/services/mediaStorage.js';

const MIME_BY_EXTENSION = new Map([
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
  ['.gif', 'image/gif'],
  ['.avif', 'image/avif'],
]);

if (env.mediaStorage !== 'r2') {
  throw new Error('Set MEDIA_STORAGE=r2 and configure R2 credentials before migrating existing uploads');
}

const uploadsDir = path.resolve(process.cwd(), 'uploads');
await fs.mkdir(uploadsDir, { recursive: true });
const entries = await fs.readdir(uploadsDir, { withFileTypes: true });
const files = entries.filter(entry => entry.isFile());
if (!files.length) {
  console.log('No existing upload files found to migrate.');
} else {
  for (const entry of files) {
    const extension = path.extname(entry.name).toLowerCase();
    const mimetype = MIME_BY_EXTENSION.get(extension);
    if (!mimetype) throw new Error(`Unsupported file in uploads directory: ${entry.name}`);
    const filePath = path.join(uploadsDir, entry.name);
    const stat = await fs.stat(filePath);
    await copyMediaFileToR2({
      path: filePath,
      filename: entry.name,
      mimetype,
      size: stat.size,
    });
    console.log(`Copied ${entry.name} to R2 without removing the local copy.`);
  }
}
