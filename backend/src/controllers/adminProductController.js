import { z } from 'zod';
import { parse } from 'csv-parse/sync';
import mongoose from 'mongoose';
import { Product } from '../models/Product.js';
import { ProductVariant } from '../models/ProductVariant.js';
import { Category } from '../models/Category.js';
import { Cart } from '../models/Cart.js';
import { FeaturedProduct } from '../models/Content.js';
import { Order } from '../models/Order.js';
import { InventoryMovement } from '../models/InventoryMovement.js';
import { ActivityLog } from '../models/ActivityLog.js';
import { Notification } from '../models/Notification.js';
import { Review } from '../models/Review.js';
import {
  AGE_GROUPS,
  AGE_GROUP_LABEL_MAX_LENGTH,
  AGE_GROUP_LABELS,
  ALL_AGES_LABEL,
  MAX_AGE_GROUPS_PER_PRODUCT,
  deriveAgeGroupsFromVariants,
  getAdditionalAgeGroupLabels,
  normalizeAgeGroupLabel,
  normalizeAgeGroupSelection,
} from '../lib/ageGroups.js';
import { recomputeProductRating } from '../services/reviewService.js';
import { cleanupRemovedMedia } from '../services/mediaCleanupService.js';
import { HttpError } from '../utils/httpError.js';
import { withOptionalTransaction } from '../utils/withOptionalTransaction.js';

function slugify(s) { return String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }

const imageUrlSchema = z.string().refine((value) => {
  if (/^\/uploads\/[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(value)) return true;
  try {
    const protocol = new URL(value).protocol;
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}, 'Invalid url');
const categoryImageSchema = z.string().max(1000).refine(
  value => value === '' ||
    (value.startsWith('/') && !value.startsWith('//') && !value.includes('..') && !value.includes('\\')) ||
    imageUrlSchema.safeParse(value).success,
  'Invalid category image URL',
);

const variantInputSchema = z.object({
  sku: z.string().trim().min(2).transform((value) => value.toUpperCase()),
  ageGroupLabel: z.string().trim().min(1),
  minAgeMonths: z.number().int().min(0),
  maxAgeMonths: z.number().int().min(0),
  price: z.number().min(0),
  discountedPrice: z.number().min(0).nullable().optional(),
  stock: z.number().int().min(0).default(0),
  lowStockThreshold: z.number().int().min(0).default(5),
  attributes: z.array(z.object({ key: z.string().trim().min(1), value: z.string().trim().min(1) })).optional().default([]),
  images: z.array(z.object({ url: imageUrlSchema, alt: z.string().optional().default('') })).optional().default([]),
  isActive: z.boolean().optional().default(true),
}).superRefine((variant, ctx) => {
  if (variant.maxAgeMonths < variant.minAgeMonths) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['maxAgeMonths'], message: 'Maximum age must be greater than or equal to minimum age' });
  }
  if (variant.discountedPrice !== null && variant.discountedPrice !== undefined && variant.discountedPrice > variant.price) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['discountedPrice'], message: 'Discounted price cannot exceed price' });
  }
});

export async function listCategories(_req, res) {
  const categories = await Category.find().sort({ sortOrder: 1, name: 1 });
  res.json({ success: true, categories });
}
function normalizeSpecifications(specs = []) {
  const seen = new Set();
  return specs
    .map((s) => ({ key: String(s.key || '').trim(), value: String(s.value || '').trim() }))
    .filter((s) => {
      if (!s.key || !s.value || seen.has(s.key.toLowerCase())) return false;
      seen.add(s.key.toLowerCase());
      return true;
    })
    .slice(0, 50);
}

const ageGroupsSchema = z.array(
  z.string().trim().min(1).max(AGE_GROUP_LABEL_MAX_LENGTH)
    .refine((label) => !/[,|;]/.test(label), 'Age group labels cannot contain , | or ;')
).max(MAX_AGE_GROUPS_PER_PRODUCT).superRefine((labels, ctx) => {
  const seen = new Set();
  labels.forEach((value, index) => {
    const label = normalizeAgeGroupLabel(value);
    const key = label?.toLowerCase();
    if (key && seen.has(key)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [index],
        message: 'Age group labels must be unique, ignoring case',
      });
    }
    if (key) seen.add(key);
  });
}).transform(normalizeAgeGroupSelection);

export async function listAgeGroups(_req, res) {
  const storedLabels = await Product.distinct('ageGroups');
  res.json({
    success: true,
    ageGroups: AGE_GROUPS,
    allAgesLabel: ALL_AGES_LABEL,
    selectableAgeGroups: [...AGE_GROUP_LABELS, ...getAdditionalAgeGroupLabels(storedLabels)],
  });
}

export async function createCategory(req, res) {
  const schema = z.object({ name: z.string().trim().min(2), description: z.string().optional(), image: categoryImageSchema.optional().default(''), isActive: z.boolean().optional(), sortOrder: z.number().optional() });
  const data = schema.parse(req.body);
  // Normalize legacy duplicate sortOrder values (e.g. all zero) before appending,
  // so a new category never disrupts the existing display order.
  const existing = await Category.find().sort({ sortOrder: 1, name: 1 }).select('_id');
  const sortOrder = data.sortOrder !== undefined ? data.sortOrder : existing.length;
  if (data.sortOrder === undefined && existing.length) {
    await Promise.all(existing.map((c, index) => Category.findByIdAndUpdate(c._id, { sortOrder: index })));
  }
  const cat = await Category.create({ ...data, slug: slugify(data.name), sortOrder });
  await ActivityLog.create({ actor: req.user._id, action: 'create', entityType: 'Category', entityId: cat._id.toString(), summary: `Created category ${cat.name}` });
  res.status(201).json({ success: true, category: cat });
}
export async function reorderCategories(req, res) {
  const schema = z.object({ ids: z.array(z.string().refine(mongoose.isValidObjectId, 'Invalid category ID')) });
  const { ids } = schema.parse(req.body);
  const uniqueIds = [...new Set(ids)];
  const all = await Category.find().sort({ sortOrder: 1, name: 1 }).select('_id');
  const known = new Set(all.map((c) => String(c._id)));
  if (uniqueIds.some((id) => !known.has(id))) throw new HttpError(400, 'Unknown category ID in reorder list');
  // Any category omitted from the list keeps its relative position after the ordered ones.
  const ordered = [...uniqueIds, ...all.map((c) => String(c._id)).filter((id) => !uniqueIds.includes(id))];
  await Promise.all(ordered.map((id, index) => Category.findByIdAndUpdate(id, { sortOrder: index })));
  await ActivityLog.create({ actor: req.user._id, action: 'reorder', entityType: 'Category', entityId: 'all', summary: 'Reordered categories' });
  const categories = await Category.find().sort({ sortOrder: 1, name: 1 });
  res.json({ success: true, categories });
}
export async function updateCategory(req, res) {
  const cat = await Category.findById(req.params.id);
  if (!cat) throw new HttpError(404, 'Category not found');
  const schema = z.object({ name: z.string().trim().min(2).optional(), description: z.string().optional(), image: categoryImageSchema.optional(), isActive: z.boolean().optional(), sortOrder: z.number().optional() });
  const data = schema.parse(req.body);
  const previousImage = cat.image;
  if (data.name) { cat.name = data.name; cat.slug = slugify(data.name); }
  Object.assign(cat, { ...data, name: cat.name, slug: cat.slug });
  await cat.validate();
  await cleanupRemovedMedia(previousImage, cat.image, { categories: [cat._id] });
  await cat.save();
  res.json({ success: true, category: cat });
}
export async function deleteCategory(req, res) {
  const count = await Product.countDocuments({ category: req.params.id });
  if (count > 0) throw new HttpError(400, 'Cannot delete a category that has products. Deactivate it instead.');
  const category = await Category.findById(req.params.id);
  if (category) {
    await cleanupRemovedMedia(category.image, '', { categories: [category._id] });
    await category.deleteOne();
  }
  res.json({ success: true });
}

export async function listProducts(req, res) {
  const { q, category, status, ageGroup, page = '1', limit = '20' } = req.query;
  const filter = {};
  if (q) filter.name = new RegExp(String(q).trim().replace(/[.*+?^${}()|[\]\\]/g,'\\$&'), 'i');
  if (category && mongoose.isValidObjectId(category)) filter.category = category;
  if (ageGroup === '__untagged__') filter.ageGroups = { $size: 0 };
  else if (ageGroup) {
    const requested = normalizeAgeGroupSelection(
      String(ageGroup).split(',').map(s => s.trim()).filter(Boolean)
    );
    // Universal "All Ages" products appear under every age filter.
    filter.ageGroups = requested.length === 1 && requested[0] === ALL_AGES_LABEL
      ? ALL_AGES_LABEL
      : { $in: [...requested, ALL_AGES_LABEL] };
  }
  if (status === 'active') { filter.isActive = true; filter.isArchived = { $ne: true }; }
  else if (status === 'inactive') { filter.isActive = false; filter.isArchived = { $ne: true }; }
  else if (status === 'archived') { filter.isArchived = true; }
  // 'all' or default: return everything (including archived) so admins can manage all stock.
  const pageNum = Math.max(1, parseInt(page,10)||1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit,10)||20));
  const [products, total] = await Promise.all([
    Product.find(filter).populate('category').sort({ createdAt: -1 }).skip((pageNum-1)*limitNum).limit(limitNum),
    Product.countDocuments(filter)
  ]);
  // attach variant summary
  const ids = products.map(p=>p._id);
  const variantAgg = await ProductVariant.aggregate([
    { $match: { product: { $in: ids } } },
    { $group: { _id: '$product', count: { $sum: 1 }, totalStock: { $sum: '$stock' }, minPrice: { $min: '$price' }, maxPrice: { $max: '$price' } } }
  ]);
  const byProduct = new Map(variantAgg.map(v => [String(v._id), v]));
  res.json({ success: true, products: products.map(p => ({ ...p.toObject(), variantSummary: byProduct.get(String(p._id)) || { count:0,totalStock:0 } })), total, page: pageNum, pages: Math.ceil(total/limitNum) });
}

export async function listInventory(req, res) {
  const { q = '', status = 'all', sort = 'sku_asc', page = '1', limit = '50' } = req.query;
  const statusFilters = {
    all: {},
    low: { $expr: { $and: [{ $gt: ['$stock', 0] }, { $lte: ['$stock', '$lowStockThreshold'] }] } },
    out: { stock: { $lte: 0 } },
    in_stock: { stock: { $gt: 0 }, $expr: { $gt: ['$stock', '$lowStockThreshold'] } },
  };
  if (!Object.hasOwn(statusFilters, status)) throw new HttpError(400, 'Invalid inventory status filter');

  const filter = { ...statusFilters[status] };
  const search = String(q).trim();
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const expression = new RegExp(escaped, 'i');
    const categoryIds = await Category.find({ name: expression }).distinct('_id');
    const productIds = await Product.find({
      $or: [{ name: expression }, { slug: expression }, ...(categoryIds.length ? [{ category: { $in: categoryIds } }] : [])],
    }).distinct('_id');
    filter.$or = [{ sku: expression }, { product: { $in: productIds } }];
  }

  const sorts = {
    sku_asc: { sku: 1 },
    sku_desc: { sku: -1 },
    price_asc: { price: 1, sku: 1 },
    price_desc: { price: -1, sku: 1 },
    stock_asc: { stock: 1, sku: 1 },
    stock_desc: { stock: -1, sku: 1 },
  };
  if (!Object.hasOwn(sorts, sort)) throw new HttpError(400, 'Invalid inventory sort order');
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
  const [items, total, aggregate, totalProducts] = await Promise.all([
    ProductVariant.find(filter)
      .populate({ path: 'product', select: 'name slug category', populate: { path: 'category', select: 'name slug' } })
      .sort(sorts[sort]).skip((pageNum - 1) * limitNum).limit(limitNum),
    ProductVariant.countDocuments(filter),
    ProductVariant.aggregate([
      { $match: { isActive: true } },
      { $group: {
        _id: null,
        totalVariants: { $sum: 1 },
        totalStock: { $sum: '$stock' },
        lowStock: { $sum: { $cond: [{ $and: [{ $gt: ['$stock', 0] }, { $lte: ['$stock', '$lowStockThreshold'] }] }, 1, 0] } },
        outOfStock: { $sum: { $cond: [{ $lte: ['$stock', 0] }, 1, 0] } },
      } },
    ]),
    Product.countDocuments({ isActive: true }),
  ]);
  const summary = aggregate[0] || { totalVariants: 0, totalStock: 0, lowStock: 0, outOfStock: 0 };
  res.json({
    success: true,
    items,
    total,
    page: pageNum,
    pages: Math.ceil(total / limitNum),
    summary: { ...summary, totalProducts },
  });
}

export async function getProduct(req, res) {
  const product = await Product.findById(req.params.id).populate('category');
  if (!product) throw new HttpError(404, 'Product not found');
  const variants = await ProductVariant.find({ product: product._id }).sort({ minAgeMonths: 1 });
  res.json({ success: true, product, variants });
}

export async function createProduct(req, res) {
  const schema = z.object({
    name: z.string().min(2),
    description: z.string().optional().default(''),
    shortDescription: z.string().optional().default(''),
    category: z.string().min(1),
    gender: z.enum(['boys','girls','unisex']).default('unisex'),
    images: z.array(z.object({ url: imageUrlSchema, alt: z.string().optional().default(''), isPrimary: z.boolean().optional().default(false), sortOrder: z.number().optional().default(0) })).optional().default([]),
    specifications: z.array(z.object({ key: z.string(), value: z.string() })).optional().default([]),
    ageGroups: ageGroupsSchema.optional().default([]),
    tags: z.array(z.string()).optional().default([]),
    isActive: z.boolean().optional().default(true),
    isArchived: z.boolean().optional().default(false),
    isFeatured: z.boolean().optional().default(false),
    variants: z.array(variantInputSchema).optional().default([]),
  }).superRefine((data, ctx) => {
    const seenSkus = new Set();
    data.variants.forEach((variant, index) => {
      if (seenSkus.has(variant.sku)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['variants', index, 'sku'], message: `Duplicate SKU ${variant.sku}` });
      }
      seenSkus.add(variant.sku);
    });
  });
  const { variants, ...rawData } = schema.parse(req.body);
  const data = {
    ...rawData,
    specifications: normalizeSpecifications(rawData.specifications),
    ageGroups: normalizeAgeGroupSelection(rawData.ageGroups),
    ageGroupSource: rawData.ageGroups.length ? 'manual' : null,
  };
  const cat = await Category.findById(data.category);
  if (!cat) throw new HttpError(400, 'Invalid category');
  const baseSlug = slugify(data.name);
  let slug = baseSlug;
  let n = 1;
  while (await Product.findOne({ slug })) { slug = `${baseSlug}-${n++}`; }
  const created = variants.length
    ? await withOptionalTransaction(async (session) => {
      const options = session ? { session } : {};
      const [product] = await Product.create([{ ...data, slug }], options);
      const createdVariants = await ProductVariant.create(
        variants.map((variant) => ({ ...variant, product: product._id })),
        options
      );
      return { product, variants: createdVariants };
    })
    : { product: await Product.create({ ...data, slug }), variants: [] };
  const { product } = created;
  await ActivityLog.create({ actor: req.user._id, action: 'create', entityType: 'Product', entityId: product._id.toString(), summary: `Created product ${product.name}` });
  res.status(201).json({ success: true, product, variants: created.variants });
}

export async function updateProduct(req, res) {
  const product = await Product.findById(req.params.id);
  if (!product) throw new HttpError(404, 'Product not found');
  const schema = z.object({
    name: z.string().min(2).optional(),
    description: z.string().optional(),
    shortDescription: z.string().optional(),
    category: z.string().optional(),
    gender: z.enum(['boys','girls','unisex']).optional(),
    images: z.array(z.object({ url: imageUrlSchema, alt: z.string().optional().default(''), isPrimary: z.boolean().optional().default(false), sortOrder: z.number().optional().default(0) })).optional(),
    specifications: z.array(z.object({ key: z.string(), value: z.string() })).optional(),
    ageGroups: ageGroupsSchema.optional(),
    tags: z.array(z.string()).optional(),
    isActive: z.boolean().optional(),
    isArchived: z.boolean().optional(),
    isFeatured: z.boolean().optional(),
  });
  const rawData = schema.parse(req.body);
  const data = {
    ...rawData,
    ...(rawData.specifications !== undefined ? { specifications: normalizeSpecifications(rawData.specifications) } : {}),
    ...(rawData.ageGroups !== undefined ? {
      ageGroups: normalizeAgeGroupSelection(rawData.ageGroups),
      ageGroupSource: rawData.ageGroups.length ? 'manual' : null,
    } : {}),
  };
  if (data.category) {
    const cat = await Category.findById(data.category);
    if (!cat) throw new HttpError(400, 'Invalid category');
  }
  const previousImages = product.images.map(image => ({ url: image.url }));
  if (data.name && data.name !== product.name) {
    const baseSlug = slugify(data.name);
    let slug = baseSlug; let n=1;
    while (await Product.findOne({ slug, _id: { $ne: product._id } })) { slug = `${baseSlug}-${n++}`; }
    product.slug = slug;
  }
  Object.assign(product, data);
  await product.validate();
  if (data.images !== undefined) {
    await cleanupRemovedMedia(previousImages, product.images, { products: [product._id] });
  }
  await product.save();
  await ActivityLog.create({ actor: req.user._id, action: 'update', entityType: 'Product', entityId: product._id.toString(), summary: `Updated product ${product.name}` });
  res.json({ success: true, product });
}

async function removeProduct(product, actor) {
  // Historical order protection: never permanently delete a product referenced
  // by an active/unsettled order, because cancellation/refund stock release needs
  // its variants. Settled historical orders keep full item snapshots and remain
  // untouched; archiving is the safe option for ordered catalogues.
  const activeOrder = await Order.exists({
    'items.product': product._id,
    fulfillmentStatus: { $nin: ['cancelled', 'delivered', 'returned'] },
  });
  if (activeOrder) {
    throw new HttpError(400, 'Cannot delete this product while it is part of an active order. Archive it instead; settled historical orders remain preserved via their snapshots.');
  }
  const variants = await ProductVariant.find({ product: product._id }).select('_id images').lean();
  await cleanupRemovedMedia(
    [product.images, variants.map(variant => variant.images || [])],
    [],
    {
      products: [product._id],
      variants: variants.map(variant => variant._id),
      cartProducts: [product._id],
      cartVariants: variants.map(variant => variant._id),
    }
  );
  await Promise.all([
    ProductVariant.deleteMany({ product: product._id }),
    Review.deleteMany({ product: product._id }),
    Cart.updateMany({}, { $pull: { items: { product: product._id } } }),
    FeaturedProduct.deleteMany({ product: product._id }),
  ]);
  await product.deleteOne();
  await ActivityLog.create({ actor, action: 'delete', entityType: 'Product', entityId: product._id.toString(), summary: `Deleted product ${product.name}` });
}

export async function deleteProduct(req, res) {
  const product = await Product.findById(req.params.id);
  if (!product) throw new HttpError(404, 'Product not found');
  await removeProduct(product, req.user._id);
  res.json({ success: true });
}

export async function archiveProduct(req, res) {
  const product = await Product.findById(req.params.id);
  if (!product) throw new HttpError(404, 'Product not found');
  product.isArchived = true;
  product.isActive = false;
  await product.save();
  await ActivityLog.create({ actor: req.user._id, action: 'archive', entityType: 'Product', entityId: product._id.toString(), summary: `Archived product ${product.name}` });
  res.json({ success: true, product });
}

export async function restoreProduct(req, res) {
  const product = await Product.findById(req.params.id);
  if (!product) throw new HttpError(404, 'Product not found');
  product.isArchived = false;
  product.isActive = true;
  await product.save();
  await ActivityLog.create({ actor: req.user._id, action: 'restore', entityType: 'Product', entityId: product._id.toString(), summary: `Restored product ${product.name}` });
  res.json({ success: true, product });
}

export async function bulkUpdateProducts(req, res) {
  const schema = z.object({
    ids: z.array(z.string().refine(mongoose.isValidObjectId, 'Invalid product ID')).min(1).max(200),
    action: z.enum(['set_age_groups', 'activate', 'deactivate', 'archive', 'restore', 'delete']),
    ageGroups: ageGroupsSchema.optional(),
  }).superRefine((data, ctx) => {
    if (data.action === 'set_age_groups' && !data.ageGroups) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['ageGroups'], message: 'ageGroups is required for set_age_groups' });
    }
  });
  const { ids, action, ageGroups } = schema.parse(req.body);
  const uniqueIds = [...new Set(ids)];
  if (action === 'delete') {
    const foundProducts = await Product.find({ _id: { $in: uniqueIds } });
    if (foundProducts.length !== uniqueIds.length) {
      throw new HttpError(404, 'One or more selected products no longer exist. No products were deleted; refresh the list and try again.');
    }
    const productsById = new Map(foundProducts.map(product => [product._id.toString(), product]));
    const products = uniqueIds.map(id => productsById.get(id));
    const requestedIds = new Set(uniqueIds);
    const activeOrders = await Order.find({
      'items.product': { $in: uniqueIds },
      fulfillmentStatus: { $nin: ['cancelled', 'delivered', 'returned'] },
    }).select('items.product').lean();
    const protectedIds = new Set(activeOrders.flatMap(order =>
      (order.items || []).map(item => String(item.product)).filter(id => requestedIds.has(id))
    ));
    if (protectedIds.size) {
      const protectedProducts = products.filter(product => protectedIds.has(product._id.toString()));
      const names = protectedProducts.slice(0, 3).map(product => product.name).join(', ');
      const remaining = protectedProducts.length - 3;
      throw new HttpError(
        400,
        `No products were deleted. ${protectedProducts.length} selected product(s) are in active orders (${names}${remaining > 0 ? ` and ${remaining} more` : ''}); archive them instead.`
      );
    }

    const deletedProducts = [];
    const failures = [];
    for (const product of products) {
      try {
        await removeProduct(product, req.user._id);
        deletedProducts.push({ id: product._id.toString(), name: product.name });
      } catch (error) {
        failures.push({
          id: product._id.toString(),
          name: product.name,
          message: error instanceof Error ? error.message : 'Unexpected product deletion failure.',
        });
        break;
      }
    }
    const notAttempted = products.length - deletedProducts.length - failures.length;
    await ActivityLog.create({
      actor: req.user._id,
      action: 'bulk_delete',
      entityType: 'Product',
      entityId: 'bulk',
      summary: `Bulk deleted ${deletedProducts.length} of ${products.length} selected product(s)`,
    });
    return res.json({
      success: failures.length === 0,
      deleted: deletedProducts.length,
      deletedProducts,
      failures,
      notAttempted,
    });
  }
  const patch = {};
  if (action === 'set_age_groups') {
    patch.ageGroups = normalizeAgeGroupSelection(ageGroups);
    patch.ageGroupSource = patch.ageGroups.length ? 'manual' : null;
  } else if (action === 'activate') { patch.isActive = true; patch.isArchived = false; }
  else if (action === 'deactivate') { patch.isActive = false; }
  else if (action === 'archive') { patch.isActive = false; patch.isArchived = true; }
  else if (action === 'restore') { patch.isActive = true; patch.isArchived = false; }
  const result = await Product.updateMany({ _id: { $in: uniqueIds } }, { $set: patch });
  await ActivityLog.create({ actor: req.user._id, action: `bulk_${action}`, entityType: 'Product', entityId: 'bulk', summary: `Bulk ${action} on ${result.modifiedCount} product(s)` });
  res.json({ success: true, updated: result.modifiedCount });
}

export async function rederiveAgeGroups(req, res) {
  const products = await Product.find({ $or: [{ ageGroupSource: { $in: ['derived', null] } }, { ageGroups: { $size: 0 } }] }).select('_id');
  const ids = products.map(p => p._id);
  const variants = await ProductVariant.find({ product: { $in: ids }, isActive: true }).select('product minAgeMonths maxAgeMonths isActive');
  const byProduct = new Map();
  for (const v of variants) {
    if (!byProduct.has(String(v.product))) byProduct.set(String(v.product), []);
    byProduct.get(String(v.product)).push(v);
  }
  let updated = 0;
  for (const p of products) {
    const labels = deriveAgeGroupsFromVariants(byProduct.get(String(p._id)) || []);
    await Product.updateOne({ _id: p._id }, { $set: { ageGroups: labels, ageGroupSource: labels.length ? 'derived' : null } });
    updated++;
  }
  await ActivityLog.create({ actor: req.user._id, action: 'rederive_age_groups', entityType: 'Product', entityId: 'all', summary: `Derived age groups for ${updated} product(s)` });
  res.json({ success: true, updated });
}

// Variants
export async function createVariant(req, res) {
  const product = await Product.findById(req.params.productId);
  if (!product) throw new HttpError(404, 'Product not found');
  const data = variantInputSchema.parse(req.body);
  const variant = await ProductVariant.create({ ...data, product: product._id });
  await ActivityLog.create({ actor: req.user._id, action: 'create', entityType: 'ProductVariant', entityId: variant._id.toString(), summary: `Created variant ${variant.sku} for ${product.name}` });
  res.status(201).json({ success: true, variant });
}

export async function updateVariant(req, res) {
  const schema = z.object({
    sku: z.string().min(2).optional(),
    ageGroupLabel: z.string().min(1).optional(),
    minAgeMonths: z.number().int().min(0).optional(),
    maxAgeMonths: z.number().int().min(0).optional(),
    price: z.number().min(0).optional(),
    discountedPrice: z.number().min(0).nullable().optional(),
    stock: z.number().int().min(0).optional(), // prefer inventory adjust endpoint, but allow direct edit
    lowStockThreshold: z.number().int().min(0).optional(),
    attributes: z.array(z.object({ key: z.string().trim().min(1), value: z.string().trim().min(1) })).optional(),
    images: z.array(z.object({ url: imageUrlSchema, alt: z.string().optional().default('') })).optional(),
    isActive: z.boolean().optional(),
    reason: z.string().trim().min(2).max(500).optional(),
  });
  const data = schema.parse(req.body);
  if (data.sku) data.sku = data.sku.toUpperCase().trim();

  const { reason, ...updates } = data;
  const variant = await withOptionalTransaction(async session => {
    const currentQuery = ProductVariant.findById(req.params.variantId);
    if (session) currentQuery.session(session);
    const current = await currentQuery;
    if (!current) throw new HttpError(404, 'Variant not found');
    current.set(updates);
    await current.validate();
    if (updates.images !== undefined) {
      await cleanupRemovedMedia(current.images, updates.images, { variants: [current._id] });
    }
    const filter = { _id: current._id };
    if (updates.stock !== undefined) filter.stock = current.stock;

    const updated = Object.keys(updates).length
      ? await ProductVariant.findOneAndUpdate(
        filter,
        { $set: updates },
        { new: true, runValidators: true, ...(session ? { session } : {}) }
      )
      : current;
    if (!updated) throw new HttpError(409, 'Stock changed. Refresh and try again.');
    if (updates.stock !== undefined && updates.stock !== current.stock) {
      await InventoryMovement.create([{
        product: current.product, variant: current._id, sku: current.sku,
        previousQuantity: current.stock, newQuantity: updated.stock, delta: updated.stock - current.stock,
        reason: reason || 'Manual stock edit via variant update',
        type: 'manual_adjustment', actor: req.user._id,
      }], session ? { session } : {});
    }
    return updated;
  });
  res.json({ success: true, variant });
}

export async function deleteVariant(req, res) {
  const variant = await ProductVariant.findById(req.params.variantId);
  if (!variant) throw new HttpError(404, 'Variant not found');
  await cleanupRemovedMedia(variant.images, [], { variants: [variant._id] });
  await variant.deleteOne();
  res.json({ success: true });
}

export async function adjustInventory(req, res) {
  const schema = z.object({
    variantId: z.string().refine(mongoose.isValidObjectId, 'Invalid variant ID'),
    operation: z.enum(['add', 'deduct', 'set']).optional(),
    quantity: z.number().int().min(0).optional(),
    newQuantity: z.number().int().min(0).optional(),
    reason: z.string().trim().min(2).max(500),
  }).superRefine((data, ctx) => {
    const operation = data.operation || 'set';
    const quantity = data.operation ? data.quantity : (data.newQuantity ?? data.quantity);
    if (quantity === undefined || ((operation === 'add' || operation === 'deduct') && quantity < 1)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['quantity'], message: 'A valid quantity is required for this operation' });
    }
  });
  const data = schema.parse(req.body);
  const operation = data.operation || 'set';
  const quantity = data.operation ? data.quantity : (data.newQuantity ?? data.quantity);
  let movement;
  await withOptionalTransaction(async (session) => {
    const variantQuery = ProductVariant.findById(data.variantId);
    if (session) variantQuery.session(session);
    const current = await variantQuery;
    if (!current) throw new HttpError(404, 'Variant not found');

    let updated;
    let previousQuantity;
    if (operation === 'set') {
      previousQuantity = current.stock;
      updated = await ProductVariant.findOneAndUpdate(
        { _id: current._id, stock: current.stock },
        { $set: { stock: quantity } },
        { new: true, ...(session ? { session } : {}) }
      );
    } else {
      const delta = operation === 'add' ? quantity : -quantity;
      previousQuantity = current.stock;
      updated = await ProductVariant.findOneAndUpdate(
        { _id: current._id, ...(delta < 0 ? { stock: { $gte: quantity } } : {}) },
        { $inc: { stock: delta } },
        { new: true, ...(session ? { session } : {}) }
      );
    }
    if (!updated) throw new HttpError(409, operation === 'deduct' ? 'Cannot deduct more stock than is available' : 'Stock changed. Refresh and try again.');
    const delta = updated.stock - previousQuantity;
    if (delta !== 0) {
      movement = {
        product: current.product, variant: current._id, sku: current.sku,
        previousQuantity, newQuantity: updated.stock, delta,
        reason: data.reason,
        type: operation === 'set' ? 'manual_adjustment' : (delta > 0 ? 'stock_in' : 'stock_out'),
        actor: req.user._id,
      };
      await InventoryMovement.create([movement], session ? { session } : {});
    }
  });

  const variant = await ProductVariant.findById(data.variantId).populate('product');
  if (!variant) throw new HttpError(404, 'Variant not found');
  await ActivityLog.create({ actor: req.user._id, action: 'inventory_adjust', entityType: 'ProductVariant', entityId: variant._id.toString(), summary: `Adjusted stock for ${variant.sku}: ${movement?.delta ?? 0} (${data.reason})` });
  if (variant.stock === 0) {
    await Notification.create({ type: 'out_of_stock', title: 'Variant out of stock', message: `${variant.product?.name || 'Product'} (${variant.ageGroupLabel}) is out of stock.`, link: `/admin/products/${variant.product?._id || variant.product}` });
  } else if (variant.stock <= variant.lowStockThreshold) {
    await Notification.create({ type: 'low_stock', title: 'Low stock alert', message: `${variant.product?.name || 'Product'} (${variant.ageGroupLabel}) is low on stock (${variant.stock}).`, link: `/admin/products/${variant.product?._id || variant.product}` });
  }
  res.json({ success: true, variant });
}

export async function listInventoryMovements(req, res) {
  const { variantId, productId, page='1', limit='50' } = req.query;
  const filter = {};
  if (variantId && mongoose.isValidObjectId(variantId)) filter.variant = variantId;
  if (productId && mongoose.isValidObjectId(productId)) filter.product = productId;
  const pageNum = Math.max(1, parseInt(page,10)||1);
  const limitNum = Math.min(100, parseInt(limit,10)||50);
  const [movements, total] = await Promise.all([
    InventoryMovement.find(filter).populate('actor','name email').populate('product','name').populate('variant','sku ageGroupLabel').sort({ createdAt: -1 }).skip((pageNum-1)*limitNum).limit(limitNum),
    InventoryMovement.countDocuments(filter)
  ]);
  res.json({ success: true, movements, total, page: pageNum, pages: Math.ceil(total/limitNum) });
}

export async function listReviews(req, res) {
  const { q, product, isApproved, page = '1', limit = '50' } = req.query;
  const filter = {};
  if (product && mongoose.isValidObjectId(product)) filter.product = product;
  if (isApproved === 'true') filter.isApproved = true;
  else if (isApproved === 'false') filter.isApproved = false;
  if (q) {
    const rx = new RegExp(String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ title: rx }, { comment: rx }];
  }
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
  const [reviews, total] = await Promise.all([
    Review.find(filter)
      .populate('user', 'name email')
      .populate('product', 'name slug')
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum),
    Review.countDocuments(filter),
  ]);
  res.json({ success: true, reviews, total, page: pageNum, pages: Math.ceil(total / limitNum) });
}

export async function moderateReview(req, res) {
  const review = await Review.findById(req.params.id);
  if (!review) throw new HttpError(404, 'Review not found');
  const schema = z.object({ isApproved: z.boolean() });
  const { isApproved } = schema.parse(req.body);
  review.isApproved = isApproved;
  await review.save();
  await recomputeProductRating(review.product);
  await ActivityLog.create({ actor: req.user._id, action: isApproved ? 'approve' : 'reject', entityType: 'Review', entityId: review._id.toString(), summary: `${isApproved ? 'Approved' : 'Rejected'} review for product ${review.product}` });
  res.json({ success: true, review });
}

export async function removeReview(req, res) {
  const review = await Review.findById(req.params.id);
  if (!review) throw new HttpError(404, 'Review not found');
  const productId = review.product;
  await review.deleteOne();
  await recomputeProductRating(productId);
  await ActivityLog.create({ actor: req.user._id, action: 'delete', entityType: 'Review', entityId: req.params.id, summary: `Removed review ${req.params.id}` });
  res.json({ success: true });
}
