#!/usr/bin/env node
/**
 * Copy existing local /uploads files into the configured Cloudflare R2 bucket
 * so previously uploaded URLs continue to resolve after moving to persistent
 * media storage. Existing /uploads/<file> URLs stay compatible via the
 * local-first redirect in server.js.
 */
import dotenv from 'dotenv';
dotenv.config();
import fs from 'fs';
import path from 'path';
import { env } from '../src/config/env.js';
import { copyMediaFileToR2 } from '../src/services/mediaStorage.js';

async function run() {
  if (env.mediaStorage !== 'r2') {
    console.log('MEDIA_STORAGE is not r2; nothing to sync.');
    return;
  }
  const dir = path.resolve(process.cwd(), 'uploads');
  if (!fs.existsSync(dir)) return;
  const files = fs.readdirSync(dir).filter(f => /^[A-Za-z0-9._-]+$/.test(f) && fs.statSync(path.join(dir, f)).isFile());
  let synced = 0;
  for (const file of files) {
    await copyMediaFileToR2({ path: path.join(dir, file), size: fs.statSync(path.join(dir, file)).size, mimetype: 'application/octet-stream', filename: file });
    synced++;
  }
  console.log(`Synced ${synced}/${files.length} local upload(s) to R2.`);
}

run().catch(err => { console.error(err); process.exit(1); });
