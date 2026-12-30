import path from 'path';
import fs from 'fs';
import { HttpError } from '../utils/httpError.js';
import { env } from '../config/env.js';
import { uploadMediaFile } from '../services/mediaStorage.js';

const IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);

// Validate actual file bytes, not just the client-supplied MIME header.
function hasValidImageSignature(filePath, mime) {
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.alloc(16);
  try { fs.readSync(fd, buf, 0, 16, 0); } finally { fs.closeSync(fd); }
  switch (mime) {
    case 'image/jpeg': return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case 'image/png': return buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case 'image/gif': return buf.subarray(0, 6).toString('ascii').startsWith('GIF8');
    case 'image/webp': return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
    case 'image/avif': return buf.subarray(4, 8).toString('ascii') === 'ftyp' && /^avi[fs]/.test(buf.subarray(8, 12).toString('ascii'));
    default: return false;
  }
}
function cleanup(file) {
  try {
    fs.unlinkSync(file.path);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
}

function cleanupAll(files) {
  const errors = [];
  for (const file of files) {
    try { cleanup(file); } catch (error) { errors.push(error); }
  }
  if (errors.length) throw new AggregateError(errors, 'Could not clean up rejected image uploads');
}

export function ensureUploadsDir() {
  const dir = env.uploadsDir;
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.accessSync(dir, fs.constants.R_OK | fs.constants.W_OK);
  return dir;
}

export function fileToPublicUrl(filename) {
  return `/uploads/${encodeURIComponent(filename)}`;
}

async function fileResponse(file) {
  const url = await uploadMediaFile(file);
  return {
    filename: file.filename,
    originalName: file.originalname,
    mimeType: file.mimetype,
    size: file.size,
    url,
    path: url,
  };
}

export async function uploadImage(_req, res) {
  const file = _req.file;
  if (!file) throw new HttpError(400, 'Image file is required (field name: file)');
  if (!IMAGE_MIME.has(file.mimetype) || !hasValidImageSignature(file.path, file.mimetype)) {
    cleanup(file);
    throw new HttpError(400, 'Only valid image files are allowed (jpg, png, webp, gif, avif)');
  }
  let uploaded;
  try {
    uploaded = await fileResponse(file);
  } catch (error) {
    if (env.mediaStorage === 'r2') cleanup(file);
    throw error;
  }
  res.status(201).json({
    success: true,
    file: uploaded,
    url: uploaded.url,
  });
}

export async function uploadImages(_req, res) {
  const files = _req.files || [];
  if (!files.length) throw new HttpError(400, 'At least one image file is required (field name: files)');
  let invalidFile;
  try {
    invalidFile = files.find(file => !IMAGE_MIME.has(file.mimetype) || !hasValidImageSignature(file.path, file.mimetype));
  } catch (error) {
    cleanupAll(files);
    throw error;
  }
  if (invalidFile) {
    cleanupAll(files);
    throw new HttpError(400, `Invalid image file: ${invalidFile.originalname}. Only valid jpg, png, webp, gif, avif files are allowed.`);
  }
  let uploaded = [];
  try {
    for (const file of files) uploaded.push(await fileResponse(file));
  } catch (error) {
    if (env.mediaStorage === 'r2') cleanupAll(files);
    throw error;
  }
  res.status(201).json({ success: true, files: uploaded });
}
