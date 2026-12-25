import path from 'path';
import fs from 'fs';
import { HttpError } from '../utils/httpError.js';

const IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);

export function ensureUploadsDir() {
  const dir = path.resolve(process.cwd(), 'uploads');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function fileToPublicUrl(req, filename) {
  const base = `${req.protocol}://${req.get('host')}`;
  return `${base}/uploads/${encodeURIComponent(filename)}`;
}

export async function uploadImage(req, res) {
  const file = req.file;
  if (!file) throw new HttpError(400, 'Image file is required (field name: file)');
  if (!IMAGE_MIME.has(file.mimetype)) {
    // cleanup
    try { fs.unlinkSync(file.path); } catch {}
    throw new HttpError(400, 'Only image files are allowed (jpg, png, webp, gif, avif)');
  }
  const url = fileToPublicUrl(req, file.filename);
  res.status(201).json({
    success: true,
    file: {
      filename: file.filename,
      originalName: file.originalname,
      mimeType: file.mimetype,
      size: file.size,
      url,
      path: `/uploads/${file.filename}`,
    },
    url,
  });
}

export async function uploadImages(req, res) {
  const files = req.files || [];
  if (!files.length) throw new HttpError(400, 'At least one image file is required (field name: files)');
  const uploaded = [];
  for (const file of files) {
    if (!IMAGE_MIME.has(file.mimetype)) {
      try { fs.unlinkSync(file.path); } catch {}
      throw new HttpError(400, `Invalid file type for ${file.originalname}. Only images are allowed.`);
    }
    uploaded.push({
      filename: file.filename,
      originalName: file.originalname,
      mimeType: file.mimetype,
      size: file.size,
      url: fileToPublicUrl(req, file.filename),
      path: `/uploads/${file.filename}`,
    });
  }
  res.status(201).json({ success: true, files: uploaded });
}
