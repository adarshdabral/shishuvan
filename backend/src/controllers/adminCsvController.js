import { parse } from 'csv-parse/sync';
import { z } from 'zod';
import { Product } from '../models/Product.js';
import { ProductVariant } from '../models/ProductVariant.js';
import { Category } from '../models/Category.js';
import { InventoryMovement } from '../models/InventoryMovement.js';
import { ActivityLog } from '../models/ActivityLog.js';
import { HttpError } from '../utils/httpError.js';

function slugify(s) { return String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }

const TEMPLATE_HEADERS = [
  'productName','productSlug','categorySlug','gender','description','shortDescription','productImageUrl','isActive','isFeatured',
  'variantSku','ageGroupLabel','minAgeMonths','maxAgeMonths','price','discountedPrice','stock','lowStockThreshold','variantImageUrl','tags'
];

export async function downloadCsvTemplate(_req, res) {
  const sample = [
    {
      productName: 'ABC Babycare Product',
      productSlug: 'abc-babycare-product',
      categorySlug: 'baby-clothing',
      gender: 'unisex',
      description: 'Soft and gentle babycare product.',
      shortDescription: 'Gentle baby essential',
      productImageUrl: 'https://example.com/abc.jpg',
      isActive: 'true',
      isFeatured: 'false',
      variantSku: 'ABC-02',
      ageGroupLabel: '2-6 months',
      minAgeMonths: '2',
      maxAgeMonths: '6',
      price: '345',
      discountedPrice: '',
      stock: '20',
      lowStockThreshold: '5',
      variantImageUrl: '',
      tags: 'baby,soft,clothing'
    }
  ];
  const header = TEMPLATE_HEADERS.join(',');
  const rows = sample.map(r => TEMPLATE_HEADERS.map(h => `"${String(r[h] ?? '').replace(/"/g,'""')}"`).join(','));
  const csv = [header, ...rows].join('\n');
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="shishuvan-product-import-template.csv"');
  res.send(csv);
}

export async function importProductsCsv(req, res) {
  if (!req.file) throw new HttpError(400, 'CSV file is required');
  const dryRun = String(req.query.dryRun || 'false') === 'true';
  let records;
  try {
    records = parse(req.file.buffer, { columns: true, skip_empty_lines: true, trim: true });
  } catch (e) {
    throw new HttpError(400, 'Invalid CSV file');
  }
  if (!records.length) throw new HttpError(400, 'CSV contains no data rows');

  // Validate headers
  const headers = Object.keys(records[0]);
  const missing = ['productName','categorySlug','variantSku','ageGroupLabel','minAgeMonths','maxAgeMonths','price','stock'].filter(h => !headers.includes(h));
  if (missing.length) throw new HttpError(400, `Missing required CSV columns: ${missing.join(', ')}`);

  const errors = [];
  const preview = [];
  let createdProducts = 0;
  let updatedProducts = 0;
  let createdVariants = 0;
  let updatedVariants = 0;

  // Preload categories
  const categories = await Category.find();
  const catBySlug = new Map(categories.map(c => [c.slug, c]));

  for (let i = 0; i < records.length; i++) {
    const row = records[i];
    const rowNum = i + 2;
    try {
      const productName = String(row.productName || '').trim();
      const categorySlug = String(row.categorySlug || '').trim().toLowerCase();
      const variantSku = String(row.variantSku || '').trim().toUpperCase();
      const ageGroupLabel = String(row.ageGroupLabel || '').trim();
      const minAgeMonths = Number(row.minAgeMonths);
      const maxAgeMonths = Number(row.maxAgeMonths);
      const price = Number(row.price);
      const stock = Number(row.stock);
      const discountedPrice = row.discountedPrice === '' || row.discountedPrice == null ? null : Number(row.discountedPrice);
      const lowStockThreshold = row.lowStockThreshold === '' || row.lowStockThreshold == null ? 5 : Number(row.lowStockThreshold);
      const gender = ['boys','girls','unisex'].includes(String(row.gender || 'unisex').toLowerCase()) ? String(row.gender).toLowerCase() : 'unisex';

      if (!productName) throw new Error('productName is required');
      if (!categorySlug) throw new Error('categorySlug is required');
      if (!variantSku) throw new Error('variantSku is required');
      if (!ageGroupLabel) throw new Error('ageGroupLabel is required');
      if (!Number.isFinite(minAgeMonths) || minAgeMonths < 0) throw new Error('minAgeMonths must be a non-negative number');
      if (!Number.isFinite(maxAgeMonths) || maxAgeMonths < minAgeMonths) throw new Error('maxAgeMonths must be >= minAgeMonths');
      if (!Number.isFinite(price) || price < 0) throw new Error('price must be a non-negative number');
      if (!Number.isInteger(stock) || stock < 0) throw new Error('stock must be a non-negative integer');
      if (discountedPrice !== null && (!Number.isFinite(discountedPrice) || discountedPrice < 0 || discountedPrice > price)) throw new Error('discountedPrice must be null or between 0 and price');

      const category = catBySlug.get(categorySlug);
      if (!category) throw new Error(`Unknown categorySlug "${categorySlug}"`);

      const productSlug = slugify(row.productSlug || productName);
      const action = (await ProductVariant.findOne({ sku: variantSku })) ? 'update' : 'create';
      preview.push({ row: rowNum, action, productName, variantSku, ageGroupLabel, price, stock });

      if (!dryRun) {
        // Upsert product by slug
        let product = await Product.findOne({ slug: productSlug });
        if (!product) {
          product = await Product.create({
            name: productName,
            slug: productSlug,
            category: category._id,
            gender,
            description: row.description || '',
            shortDescription: row.shortDescription || '',
            images: row.productImageUrl ? [{ url: row.productImageUrl, alt: productName, isPrimary: true, sortOrder: 0 }] : [],
            tags: row.tags ? String(row.tags).split(',').map(t=>t.trim().toLowerCase()).filter(Boolean) : [],
            isActive: String(row.isActive ?? 'true').toLowerCase() !== 'false',
            isFeatured: String(row.isFeatured ?? 'false').toLowerCase() === 'true',
          });
          createdProducts++;
        } else {
          // update basic fields
          product.name = productName;
          product.category = category._id;
          product.gender = gender;
          if (row.description) product.description = row.description;
          if (row.shortDescription) product.shortDescription = row.shortDescription;
          if (row.productImageUrl) product.images = [{ url: row.productImageUrl, alt: productName, isPrimary: true, sortOrder: 0 }];
          if (row.tags) product.tags = String(row.tags).split(',').map(t=>t.trim().toLowerCase()).filter(Boolean);
          product.isActive = String(row.isActive ?? 'true').toLowerCase() !== 'false';
          product.isFeatured = String(row.isFeatured ?? 'false').toLowerCase() === 'true';
          await product.save();
          updatedProducts++;
        }

        const existingVariant = await ProductVariant.findOne({ sku: variantSku });
        if (existingVariant) {
          const prevStock = existingVariant.stock;
          existingVariant.product = product._id;
          existingVariant.ageGroupLabel = ageGroupLabel;
          existingVariant.minAgeMonths = minAgeMonths;
          existingVariant.maxAgeMonths = maxAgeMonths;
          existingVariant.price = price;
          existingVariant.discountedPrice = discountedPrice;
          existingVariant.stock = stock;
          existingVariant.lowStockThreshold = lowStockThreshold;
          if (row.variantImageUrl) existingVariant.images = [{ url: row.variantImageUrl, alt: ageGroupLabel }];
          await existingVariant.save();
          if (prevStock !== stock) {
            await InventoryMovement.create({
              product: product._id, variant: existingVariant._id, sku: variantSku,
              previousQuantity: prevStock, newQuantity: stock, delta: stock - prevStock,
              reason: 'CSV import update', type: 'correction', actor: req.user._id, note: `Row ${rowNum}`
            });
          }
          updatedVariants++;
        } else {
          const variant = await ProductVariant.create({
            product: product._id, sku: variantSku, ageGroupLabel, minAgeMonths, maxAgeMonths, price, discountedPrice, stock, lowStockThreshold,
            images: row.variantImageUrl ? [{ url: row.variantImageUrl, alt: ageGroupLabel }] : [],
            isActive: true,
          });
          await InventoryMovement.create({
            product: product._id, variant: variant._id, sku: variantSku,
            previousQuantity: 0, newQuantity: stock, delta: stock,
            reason: 'CSV import create', type: 'stock_in', actor: req.user._id, note: `Row ${rowNum}`
          });
          createdVariants++;
        }
      }
    } catch (err) {
      errors.push({ row: rowNum, sku: row.variantSku, message: err.message });
    }
  }

  if (!dryRun) {
    await ActivityLog.create({ actor: req.user._id, action: 'csv_import', entityType: 'Product', entityId: '', summary: `CSV import: ${createdProducts} products created, ${updatedProducts} updated, ${createdVariants} variants created, ${updatedVariants} updated, ${errors.length} errors` });
  }

  res.json({
    success: true,
    dryRun,
    summary: { totalRows: records.length, createdProducts, updatedProducts, createdVariants, updatedVariants, errorCount: errors.length },
    errors,
    preview: preview.slice(0, 50),
  });
}
