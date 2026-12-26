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

export async function listCategories(_req, res) {
  const categories = await Category.find().sort({ sortOrder: 1, name: 1 });
  res.json({ success: true, categories });
}
export async function createCategory(req, res) {
  const schema = z.object({ name: z.string().min(2), description: z.string().optional(), image: z.string().optional(), isActive: z.boolean().optional(), sortOrder: z.number().optional() });
  const data = schema.parse(req.body);
  const cat = await Category.create({ ...data, slug: slugify(data.name) });
  await ActivityLog.create({ actor: req.user._id, action: 'create', entityType: 'Category', entityId: cat._id.toString(), summary: `Created category ${cat.name}` });
  res.status(201).json({ success: true, category: cat });
}
export async function updateCategory(req, res) {
  const cat = await Category.findById(req.params.id);
  if (!cat) throw new HttpError(404, 'Category not found');
  const schema = z.object({ name: z.string().min(2).optional(), description: z.string().optional(), image: z.string().optional(), isActive: z.boolean().optional(), sortOrder: z.number().optional() });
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
  });
  const data = schema.parse(req.body);
  const cat = await Category.findById(data.category);
  if (!cat) throw new HttpError(400, 'Invalid category');
  const baseSlug = slugify(data.name);
  let slug = baseSlug;
  let n = 1;
  while (await Product.findOne({ slug })) { slug = `${baseSlug}-${n++}`; }
  const product = await Product.create({ ...data, slug });
  await ActivityLog.create({ actor: req.user._id, action: 'create', entityType: 'Product', entityId: product._id.toString(), summary: `Created product ${product.name}` });
  res.status(201).json({ success: true, product });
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
  const schema = z.object({
    sku: z.string().min(2),
    ageGroupLabel: z.string().min(1),
    minAgeMonths: z.number().int().min(0),
    maxAgeMonths: z.number().int().min(0),
    price: z.number().min(0),
    discountedPrice: z.number().min(0).nullable().optional(),
    stock: z.number().int().min(0).default(0),
    lowStockThreshold: z.number().int().min(0).default(5),
    attributes: z.array(z.object({ key: z.string(), value: z.string() })).optional().default([]),
    images: z.array(z.object({ url: imageUrlSchema, alt: z.string().optional().default('') })).optional().default([]),
    isActive: z.boolean().optional().default(true),
  });
  const data = schema.parse(req.body);
  const variant = await ProductVariant.create({ ...data, product: product._id, sku: data.sku.toUpperCase().trim() });
  await ActivityLog.create({ actor: req.user._id, action: 'create', entityType: 'ProductVariant', entityId: variant._id.toString(), summary: `Created variant ${variant.sku} for ${product.name}` });
  res.status(201).json({ success: true, variant });
}

export async function updateVariant(req, res) {
  const variant = await ProductVariant.findById(req.params.variantId);
  if (!variant) throw new HttpError(404, 'Variant not found');
  const schema = z.object({
    sku: z.string().min(2).optional(),
    ageGroupLabel: z.string().min(1).optional(),
    minAgeMonths: z.number().int().min(0).optional(),
    maxAgeMonths: z.number().int().min(0).optional(),
    price: z.number().min(0).optional(),
    discountedPrice: z.number().min(0).nullable().optional(),
    stock: z.number().int().min(0).optional(), // prefer inventory adjust endpoint, but allow direct edit
    lowStockThreshold: z.number().int().min(0).optional(),
    attributes: z.array(z.object({ key: z.string(), value: z.string() })).optional(),
    images: z.array(z.object({ url: imageUrlSchema, alt: z.string().optional().default('') })).optional(),
    isActive: z.boolean().optional(),
  });
  const data = schema.parse(req.body);
  if (data.sku) data.sku = data.sku.toUpperCase().trim();

  // If stock changed directly, record movement
  if (data.stock !== undefined && data.stock !== variant.stock) {
    const prev = variant.stock;
    variant.stock = data.stock;
    await InventoryMovement.create({
      product: variant.product, variant: variant._id, sku: variant.sku,
      previousQuantity: prev, newQuantity: data.stock, delta: data.stock - prev,
      reason: 'Manual stock edit via variant update', type: 'manual_adjustment', actor: req.user._id
    });
    delete data.stock;
  }

  Object.assign(variant, data);
  await variant.save();
  res.json({ success: true, variant });
}

export async function deleteVariant(req, res) {
  const variant = await ProductVariant.findById(req.params.variantId);
  if (!variant) throw new HttpError(404, 'Variant not found');
  await variant.deleteOne();
  res.json({ success: true });
}

export async function adjustInventory(req, res) {
  const schema = z.object({ variantId: z.string(), newQuantity: z.number().int().min(0), reason: z.string().min(2) });
  const { variantId, newQuantity, reason } = schema.parse(req.body);
  const variant = await ProductVariant.findById(variantId).populate('product');
  if (!variant) throw new HttpError(404, 'Variant not found');
  const prev = variant.stock;
  variant.stock = newQuantity;
  await variant.save();
  await InventoryMovement.create({
    product: variant.product._id || variant.product, variant: variant._id, sku: variant.sku,
    previousQuantity: prev, newQuantity, delta: newQuantity - prev,
    reason, type: 'manual_adjustment', actor: req.user._id
  });
  await ActivityLog.create({ actor: req.user._id, action: 'inventory_adjust', entityType: 'ProductVariant', entityId: variant._id.toString(), summary: `Adjusted stock for ${variant.sku} from ${prev} to ${newQuantity}` });
  if (newQuantity === 0) {
    await Notification.create({ type: 'out_of_stock', title: 'Variant out of stock', message: `${variant.product?.name || 'Product'} (${variant.ageGroupLabel}) is out of stock.`, link: `/admin/products/${variant.product?._id || variant.product}` });
  } else if (newQuantity <= variant.lowStockThreshold) {
    await Notification.create({ type: 'low_stock', title: 'Low stock alert', message: `${variant.product?.name || 'Product'} (${variant.ageGroupLabel}) is low on stock (${newQuantity}).`, link: `/admin/products/${variant.product?._id || variant.product}` });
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
