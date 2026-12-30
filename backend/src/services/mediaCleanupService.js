import { Cart } from '../models/Cart.js';
import { Category } from '../models/Category.js';
import { CarouselItem, HomeContent, Testimonial } from '../models/Content.js';
import { Order } from '../models/Order.js';
import { Product } from '../models/Product.js';
import { ProductVariant } from '../models/ProductVariant.js';
import { HttpError } from '../utils/httpError.js';
import { deleteMediaFile, getMediaObjectReference } from './mediaStorage.js';

function collectReferences(value, storage, references = new Map(), seen = new WeakSet()) {
  if (typeof value === 'string') {
    const reference = getMediaObjectReference(value, storage);
    if (reference) references.set(reference.identity, { url: value, reference });
    return references;
  }
  if (!value || typeof value !== 'object') return references;

  if (typeof value.toObject === 'function') value = value.toObject();
  if (seen.has(value)) return references;
  seen.add(value);
  if (Array.isArray(value)) {
    for (const item of value) collectReferences(item, storage, references, seen);
  } else {
    for (const item of Object.values(value)) collectReferences(item, storage, references, seen);
  }
  return references;
}

function ids(excluded, key) {
  return new Set((excluded[key] || []).map(value => String(value)));
}

function recordIsExcluded(record, excluded, key) {
  return ids(excluded, key).has(String(record._id));
}

function addMatchingReferences(values, identities, storage, found) {
  for (const value of values) {
    const reference = getMediaObjectReference(value, storage);
    if (reference && identities.has(reference.identity)) found.add(reference.identity);
  }
}

async function findReferencedMedia(identities, aliases, excluded, storage) {
  const [
    products, variants, categories, carousels, testimonials, homeContent, carts, orders,
  ] = await Promise.all([
    Product.find({ 'images.url': { $in: aliases } }).select('images.url').lean(),
    ProductVariant.find({ 'images.url': { $in: aliases } }).select('images.url').lean(),
    Category.find({ image: { $in: aliases } }).select('image').lean(),
    CarouselItem.find({ imageUrl: { $in: aliases } }).select('imageUrl').lean(),
    Testimonial.find({ avatarUrl: { $in: aliases } }).select('avatarUrl').lean(),
    HomeContent.find().select('content').lean(),
    Cart.find({ 'items.imageSnapshot': { $in: aliases } })
      .select('items.product items.variant items.imageSnapshot').lean(),
    Order.find({ 'items.image': { $in: aliases } }).select('items.image').lean(),
  ]);
  const found = new Set();

  for (const record of products) {
    if (!recordIsExcluded(record, excluded, 'products')) {
      addMatchingReferences((record.images || []).map(image => image.url), identities, storage, found);
    }
  }
  for (const record of variants) {
    if (!recordIsExcluded(record, excluded, 'variants')) {
      addMatchingReferences((record.images || []).map(image => image.url), identities, storage, found);
    }
  }
  for (const record of categories) {
    if (!recordIsExcluded(record, excluded, 'categories')) addMatchingReferences([record.image], identities, storage, found);
  }
  for (const record of carousels) {
    if (!recordIsExcluded(record, excluded, 'carousels')) addMatchingReferences([record.imageUrl], identities, storage, found);
  }
  for (const record of testimonials) {
    if (!recordIsExcluded(record, excluded, 'testimonials')) addMatchingReferences([record.avatarUrl], identities, storage, found);
  }
  for (const record of homeContent) {
    if (!recordIsExcluded(record, excluded, 'homeContents')) {
      addMatchingReferences([...collectReferences(record.content, storage).values()].map(item => item.url), identities, storage, found);
    }
  }

  const excludedCartProducts = ids(excluded, 'cartProducts');
  const excludedCartVariants = ids(excluded, 'cartVariants');
  for (const cart of carts) {
    for (const item of cart.items || []) {
      if (excludedCartProducts.has(String(item.product)) || excludedCartVariants.has(String(item.variant))) continue;
      addMatchingReferences([item.imageSnapshot], identities, storage, found);
    }
  }
  for (const order of orders) {
    for (const item of order.items || []) addMatchingReferences([item.image], identities, storage, found);
  }

  return found;
}

export async function cleanupRemovedMedia(previousValue, nextValue, excluded = {}, storage) {
  const previous = collectReferences(previousValue, storage);
  const next = collectReferences(nextValue, storage);
  const candidates = [...previous.entries()]
    .filter(([identity]) => !next.has(identity))
    .map(([, item]) => item);
  if (!candidates.length) return;

  const identities = new Set(candidates.map(item => item.reference.identity));
  const aliases = [...new Set(candidates.flatMap(item => item.reference.aliases))];
  const referenced = await findReferencedMedia(identities, aliases, excluded, storage);

  for (const candidate of candidates) {
    if (referenced.has(candidate.reference.identity)) continue;
    try {
      await deleteMediaFile(candidate.url, storage);
    } catch (error) {
      console.error(`Media deletion failed for ${candidate.reference.key}`, error);
      throw new HttpError(
        502,
        'Could not remove the image from media storage. The database change was not saved; retry or contact support.'
      );
    }
  }
}
