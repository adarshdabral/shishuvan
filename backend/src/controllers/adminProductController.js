import { z } from 'zod';
import { parse } from 'csv-parse/sync';
import mongoose from 'mongoose';
import { Product } from '../models/Product.js';
import { ProductVariant } from '../models/ProductVariant.js';
import { Category } from '../models/Category.js';
import { InventoryMovement } from '../models/InventoryMovement.js';
import { ActivityLog } from '../models/ActivityLog.js';
import { Notification } from '../models/Notification.js';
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
export async function createCategory(req, res) {
  const schema = z.object({ name: z.string().trim().min(2), description: z.string().optional(), image: categoryImageSchema.optional().default(''), isActive: z.boolean().optional(), sortOrder: z.number().optional() });
  const data = schema.parse(req.body);
  const cat = await Category.create({ ...data, slug: slugify(data.name) });
  await ActivityLog.create({ actor: req.user._id, action: 'create', entityType: 'Category', entityId: cat._id.toString(), summary: `Created category ${cat.name}` });
  res.status(201).json({ success: true, category: cat });
}
export async function updateCategory(req, res) {
  const cat = await Category.findById(req.params.id);
  if (!cat) throw new HttpError(404, 'Category not found');
  const schema = z.object({ name: z.string().trim().min(2).optional(), description: z.string().optional(), image: categoryImageSchema.optional(), isActive: z.boolean().optional(), sortOrder: z.number().optional() });
  const data = schema.parse(req.body);
  if (data.name) { cat.name = data.name; cat.slug = slugify(data.name); }
  Object.assign(cat, { ...data, name: cat.name, slug: cat.slug });
  await cat.save();
  res.json({ success: true, category: cat });
}
export async function deleteCategory(req, res) {
  const count = await Product.countDocuments({ category: req.params.id });
  if (count > 0) throw new HttpError(400, 'Cannot delete a category that has products. Deactivate it instead.');
  await Category.findByIdAndDelete(req.params.id);
  res.json({ success: true });
}

export async function listProducts(req, res) {
  const { q, category, status, page = '1', limit = '20' } = req.query;
  const filter = {};
  if (q) filter.name = new RegExp(String(q).trim().replace(/[.*+?^${}()|[\]\\]/g,'\\$&'), 'i');
  if (category && mongoose.isValidObjectId(category)) filter.category = category;
  if (status === 'active') filter.isActive = true;
  if (status === 'inactive') filter.isActive = false;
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
    tags: z.array(z.string()).optional().default([]),
    isActive: z.boolean().optional().default(true),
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
  const { variants, ...data } = schema.parse(req.body);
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
    tags: z.array(z.string()).optional(),
    isActive: z.boolean().optional(),
    isFeatured: z.boolean().optional(),
  });
  const data = schema.parse(req.body);
  if (data.category) {
    const cat = await Category.findById(data.category);
    if (!cat) throw new HttpError(400, 'Invalid category');
  }
  if (data.name && data.name !== product.name) {
    const baseSlug = slugify(data.name);
    let slug = baseSlug; let n=1;
    while (await Product.findOne({ slug, _id: { $ne: product._id } })) { slug = `${baseSlug}-${n++}`; }
    product.slug = slug;
  }
  Object.assign(product, data);
  await product.save();
  await ActivityLog.create({ actor: req.user._id, action: 'update', entityType: 'Product', entityId: product._id.toString(), summary: `Updated product ${product.name}` });
  res.json({ success: true, product });
}

export async function deleteProduct(req, res) {
  const product = await Product.findById(req.params.id);
  if (!product) throw new HttpError(404, 'Product not found');
  await ProductVariant.deleteMany({ product: product._id });
  await product.deleteOne();
  await ActivityLog.create({ actor: req.user._id, action: 'delete', entityType: 'Product', entityId: req.params.id, summary: `Deleted product ${product.name}` });
  res.json({ success: true });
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
