import fs from 'fs';
import path from 'path';
import { Product } from '../models/Product.js';
import { ProductVariant } from '../models/ProductVariant.js';
import { Category } from '../models/Category.js';
import { CarouselItem, Testimonial, HomeContent } from '../models/Content.js';
import { env } from '../config/env.js';
import { mediaObjectExists } from '../services/mediaStorage.js';

const UPLOAD_URL_RX = /^\/uploads\/([A-Za-z0-9._-]+)$/;

async function getMediaHealth(_req, res) {
  const uploadsDir = env.uploadsDir;
  const [products, variants, categories, carousel, testimonials, home] = await Promise.all([
    Product.find().select('name images').lean(),
    ProductVariant.find().select('sku images').lean(),
    Category.find().select('name image').lean(),
    CarouselItem.find().select('title imageUrl').lean(),
    Testimonial.find().select('customerName avatarUrl').lean(),
    HomeContent.find().select('content').lean(),
  ]);
  const refs = [];
  const add = (url, owner) => {
    const m = UPLOAD_URL_RX.exec(String(url || '').trim());
    if (m) refs.push({ url, file: m[1], owner });
  };
  for (const p of products) for (const im of p.images || []) add(im.url, `Product: ${p.name}`);
  for (const v of variants) for (const im of v.images || []) add(im.url, `Variant: ${v.sku}`);
  for (const c of categories) add(c.image, `Category: ${c.name}`);
  for (const c of carousel) add(c.imageUrl, `Carousel: ${c.title}`);
  for (const t of testimonials) add(t.avatarUrl, `Testimonial: ${t.customerName}`);
  const homeText = JSON.stringify(home.map(h => h.content || {}));
  for (const match of homeText.matchAll(/"\/uploads\/[A-Za-z0-9._-]+"/g)) add(match[0].replace(/"/g, ''), 'Homepage CMS');
  const unique = new Map();
  for (const r of refs) {
    if (!unique.has(r.url)) unique.set(r.url, { ...r, owners: [] });
    unique.get(r.url).owners.push(r.owner);
  }
  const items = await Promise.all([...unique.values()].map(async r => {
    const existsLocally = fs.existsSync(path.join(uploadsDir, r.file));
    const available = env.mediaStorage === 'r2'
      ? (existsLocally || await mediaObjectExists(r.file))
      : existsLocally;
    return { url: r.url, owners: [...new Set(r.owners)], existsLocally, available };
  }));
  res.json({
    success: true,
    mode: env.mediaStorage,
    uploadsDir: env.mediaStorage === 'local' ? uploadsDir : undefined,
    total: items.length,
    missing: items.filter(i => !i.available),
  });
}

export { getMediaHealth };
