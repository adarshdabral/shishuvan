import { parse } from 'csv-parse/sync';
import { z } from 'zod';
import { Product } from '../models/Product.js';
import { ProductVariant } from '../models/ProductVariant.js';
import { Category } from '../models/Category.js';
import { InventoryMovement } from '../models/InventoryMovement.js';
import { ActivityLog } from '../models/ActivityLog.js';
import { HttpError } from '../utils/httpError.js';
import { MAX_AGE_GROUPS_PER_PRODUCT, parseAgeGroupList } from '../lib/ageGroups.js';
import { withOptionalTransaction } from '../utils/withOptionalTransaction.js';

function slugify(s) { return String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }

const TEMPLATE_HEADERS = [
  'productName','productSlug','categorySlug','gender','description','shortDescription','productImageUrl','isActive','isFeatured',
  'variantSku','ageGroupLabel','minAgeMonths','maxAgeMonths','price','discountedPrice','stock','lowStockThreshold','variantImageUrl','tags',
  'ageGroups','specifications'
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
      tags: 'baby,soft,clothing',
      ageGroups: 'All Ages',
      specifications: 'Material:Soft cotton|Care:Machine wash gentle'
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
    records = parse(req.file.buffer, { columns: headers => headers.map(header => header.trim()), skip_empty_lines: true, trim: true, bom: true });
  } catch {
    throw new HttpError(400, 'Invalid CSV file');
  }
  if (!records.length) throw new HttpError(400, 'CSV contains no data rows');

  const headers = Object.keys(records[0]);
  const missing = ['productName','variantSku','ageGroupLabel','minAgeMonths','maxAgeMonths','price','stock'].filter(h => !headers.includes(h));
  if (!['categorySlug', 'categoryName', 'category'].some(header => headers.includes(header))) missing.push('categorySlug or categoryName');
  if (missing.length) throw new HttpError(400, `Missing required CSV columns: ${missing.join(', ')}`);

  const errors = [];
  const skipped = [];
  const preview = [];
  const seenSkus = new Map();
  let importedRows = 0;
  let createdProducts = 0;
  let updatedProducts = 0;
  let createdVariants = 0;
  let updatedVariants = 0;

  const categories = await Category.find();
  const catBySlug = new Map();
  for (const category of categories) {
    catBySlug.set(slugify(category.slug), category);
    catBySlug.set(slugify(category.name), category);
  }

  for (let i = 0; i < records.length; i++) {
    const row = records[i];
    const rowNum = i + 2;
    const variantSku = String(row.variantSku || '').trim().toUpperCase();
    if (variantSku && seenSkus.has(variantSku)) {
      skipped.push({ row: rowNum, sku: variantSku, message: `Duplicate SKU in CSV; first appeared on row ${seenSkus.get(variantSku)}` });
      continue;
    }
    try {
      const productName = String(row.productName || '').trim();
      const categoryValue = String(row.categorySlug || row.categoryName || row.category || '').trim();
      const categoryKey = slugify(categoryValue);
      const ageGroupLabel = String(row.ageGroupLabel || '').trim();
      const minAgeMonths = Number(row.minAgeMonths);
      const maxAgeMonths = Number(row.maxAgeMonths);
      const price = Number(row.price);
      const stock = Number(row.stock);
      const discountedPrice = row.discountedPrice === '' || row.discountedPrice == null ? null : Number(row.discountedPrice);
      const lowStockThreshold = row.lowStockThreshold === '' || row.lowStockThreshold == null ? 5 : Number(row.lowStockThreshold);
      const genderValue = String(row.gender || 'unisex').toLowerCase();
      const gender = ['boys', 'girls', 'unisex'].includes(genderValue) ? genderValue : 'unisex';

      if (!productName) throw new Error('productName is required');
      if (!categoryValue) throw new Error('categorySlug or categoryName is required');
      if (!categoryKey) throw new Error('Category name or slug is invalid');
      if (!variantSku) throw new Error('variantSku is required');
      if (!ageGroupLabel) throw new Error('ageGroupLabel is required');
      for (const field of ['minAgeMonths', 'maxAgeMonths', 'price', 'stock']) {
        if (row[field] == null || String(row[field]).trim() === '') throw new Error(`${field} is required`);
      }
      if (!Number.isInteger(minAgeMonths) || minAgeMonths < 0) throw new Error('minAgeMonths must be a non-negative integer');
      if (!Number.isInteger(maxAgeMonths) || maxAgeMonths < minAgeMonths) throw new Error('maxAgeMonths must be an integer >= minAgeMonths');
      if (!Number.isFinite(price) || price < 0) throw new Error('price must be a non-negative number');
      if (!Number.isInteger(stock) || stock < 0) throw new Error('stock must be a non-negative integer');
      if (!Number.isInteger(lowStockThreshold) || lowStockThreshold < 0) throw new Error('lowStockThreshold must be a non-negative integer');
      if (discountedPrice !== null && (!Number.isFinite(discountedPrice) || discountedPrice < 0 || discountedPrice > price)) throw new Error('discountedPrice must be null or between 0 and price');

      const category = catBySlug.get(categoryKey);
      if (!category) throw new Error(`Unknown category "${categoryValue}"`);

      const { labels: ageGroups, invalid: invalidAgeGroups } = parseAgeGroupList(row.ageGroups);
      if (invalidAgeGroups.length) {
        throw new Error(`Invalid ageGroups: ${invalidAgeGroups.join(', ')}. Labels must be non-empty, unique ignoring case, at most 40 characters, and contain no comma, pipe, or semicolon (maximum ${MAX_AGE_GROUPS_PER_PRODUCT}).`);
      }
      const specs = [];
      if (String(row.specifications || '').trim()) {
        for (const pair of String(row.specifications).split('|')) {
          const idx = pair.indexOf(':');
          if (idx < 1 || idx === pair.length - 1) throw new Error(`Invalid specification "${pair.trim()}"; expected Key:Value separated by |`);
          const key = pair.slice(0, idx).trim();
          const value = pair.slice(idx + 1).trim();
          if (!specs.some(s => s.key.toLowerCase() === key.toLowerCase())) specs.push({ key, value });
        }
      }

      const productSlug = slugify(row.productSlug || productName);
      if (!productSlug) throw new Error('productSlug is invalid');
      if (variantSku) seenSkus.set(variantSku, rowNum);
      const existingVariant = await ProductVariant.findOne({ sku: variantSku });
      preview.push({ row: rowNum, action: existingVariant ? 'update' : 'create', productName, categoryName: category.name, variantSku, ageGroupLabel, price, stock });

      if (!dryRun) {
        const result = await withOptionalTransaction(async session => {
          const options = session ? { session } : {};
          const productQuery = Product.findOne({ slug: productSlug });
          if (session) productQuery.session(session);
          let product = await productQuery;
          const productWasCreated = !product;
          if (!product) {
            [product] = await Product.create([{
              name: productName, slug: productSlug, category: category._id, gender,
              description: row.description || '', shortDescription: row.shortDescription || '',
              images: row.productImageUrl ? [{ url: row.productImageUrl, alt: productName, isPrimary: true, sortOrder: 0 }] : [],
              tags: row.tags ? String(row.tags).split(',').map(t => t.trim().toLowerCase()).filter(Boolean) : [],
              ...(row.ageGroups !== undefined && row.ageGroups !== '' ? { ageGroups, ageGroupSource: 'manual' } : {}),
              ...(row.specifications !== undefined && row.specifications !== '' ? { specifications: specs } : {}),
              isActive: String(row.isActive ?? 'true').toLowerCase() !== 'false',
              isFeatured: String(row.isFeatured ?? 'false').toLowerCase() === 'true',
            }], options);
          } else {
            product.name = productName;
            product.category = category._id;
            product.gender = gender;
            if (row.description) product.description = row.description;
            if (row.shortDescription) product.shortDescription = row.shortDescription;
            if (row.productImageUrl) product.images = [{ url: row.productImageUrl, alt: productName, isPrimary: true, sortOrder: 0 }];
            if (row.tags) product.tags = String(row.tags).split(',').map(t => t.trim().toLowerCase()).filter(Boolean);
            if (row.ageGroups !== undefined && row.ageGroups !== '') {
              product.ageGroups = ageGroups;
              product.ageGroupSource = 'manual';
            }
            if (row.specifications !== undefined && row.specifications !== '') product.specifications = specs;
            product.isActive = String(row.isActive ?? 'true').toLowerCase() !== 'false';
            product.isFeatured = String(row.isFeatured ?? 'false').toLowerCase() === 'true';
            await product.save(options);
          }

          const variantQuery = ProductVariant.findOne({ sku: variantSku });
          if (session) variantQuery.session(session);
          let variant = await variantQuery;
          const variantWasCreated = !variant;
          if (variant) {
            const previousQuantity = variant.stock;
            Object.assign(variant, {
              product: product._id, ageGroupLabel, minAgeMonths, maxAgeMonths, price,
              discountedPrice, stock, lowStockThreshold,
              ...(row.variantImageUrl ? { images: [{ url: row.variantImageUrl, alt: ageGroupLabel }] } : {}),
            });
            await variant.save(options);
            if (previousQuantity !== stock) {
              await InventoryMovement.create([{
                product: product._id, variant: variant._id, sku: variantSku,
                previousQuantity, newQuantity: stock, delta: stock - previousQuantity,
                reason: 'CSV import update', type: 'correction', actor: req.user._id, note: `Row ${rowNum}`,
              }], options);
            }
          } else {
            [variant] = await ProductVariant.create([{
              product: product._id, sku: variantSku, ageGroupLabel, minAgeMonths, maxAgeMonths, price, discountedPrice, stock, lowStockThreshold,
              images: row.variantImageUrl ? [{ url: row.variantImageUrl, alt: ageGroupLabel }] : [],
              isActive: true,
            }], options);
            await InventoryMovement.create([{
              product: product._id, variant: variant._id, sku: variantSku,
              previousQuantity: 0, newQuantity: stock, delta: stock,
              reason: 'CSV import create', type: 'stock_in', actor: req.user._id, note: `Row ${rowNum}`,
            }], options);
          }
          return { productWasCreated, variantWasCreated };
        });
        importedRows++;
        if (result.productWasCreated) createdProducts++;
        else updatedProducts++;
        if (result.variantWasCreated) createdVariants++;
        else updatedVariants++;
      }
    } catch (err) {
      errors.push({ row: rowNum, sku: variantSku || row.variantSku, message: err.message });
    }
  }

  if (!dryRun) {
    await ActivityLog.create({ actor: req.user._id, action: 'csv_import', entityType: 'Product', entityId: '', summary: `CSV import: ${createdProducts} products created, ${updatedProducts} updated, ${createdVariants} variants created, ${updatedVariants} updated, ${errors.length} errors` });
  }

  res.json({
    success: true,
    dryRun,
    summary: {
      totalRows: records.length, readyRows: preview.length, importedRows,
      skippedRows: skipped.length, failedRows: errors.length,
      createdProducts, updatedProducts, createdVariants, updatedVariants, errorCount: errors.length,
    },
    errors,
    skipped,
    preview: preview.slice(0, 50),
  });
}

function csvCell(value) {
  const raw = String(value ?? '');
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function exportInventoryCsv(_req, res) {
  const variants = await ProductVariant.find({})
    .populate({ path: 'product', select: 'name category', populate: { path: 'category', select: 'name' } })
    .sort({ sku: 1 });
  const headers = ['sku', 'productName', 'categoryName', 'price', 'stock', 'lowStockThreshold'];
  const rows = variants.map(variant => [
    variant.sku, variant.product?.name, variant.product?.category?.name,
    variant.price, variant.stock, variant.lowStockThreshold,
  ].map(csvCell).join(','));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="shishuvan-inventory.csv"');
  res.send([headers.join(','), ...rows].join('\r\n'));
}

export async function importInventoryCsv(req, res) {
  if (!req.file) throw new HttpError(400, 'CSV file is required');
  const dryRun = String(req.query.dryRun || 'false') === 'true';
  let records;
  try {
    records = parse(req.file.buffer, { columns: headers => headers.map(header => header.trim().toLowerCase()), skip_empty_lines: true, trim: true, bom: true });
  } catch {
    throw new HttpError(400, 'Invalid CSV file');
  }
  if (!records.length) throw new HttpError(400, 'CSV contains no data rows');
  const headers = Object.keys(records[0]);
  const missing = ['sku', 'stock'].filter(header => !headers.includes(header));
  if (missing.length) throw new HttpError(400, `Missing required CSV columns: ${missing.join(', ')}`);

  const preview = [];
  const errors = [];
  const skipped = [];
  const seenSkus = new Map();
  let importedRows = 0;
  for (let index = 0; index < records.length; index++) {
    const row = records[index];
    const rowNum = index + 2;
    const sku = String(row.sku || '').trim().toUpperCase();
    if (sku && seenSkus.has(sku)) {
      skipped.push({ row: rowNum, sku, message: `Duplicate SKU in CSV; first appeared on row ${seenSkus.get(sku)}` });
      continue;
    }
    try {
      if (!sku) throw new Error('sku is required');
      if (row.stock == null || String(row.stock).trim() === '') throw new Error('stock is required');
      const stock = Number(row.stock);
      if (!Number.isInteger(stock) || stock < 0) throw new Error('stock must be a non-negative integer');
      const lowStockThreshold = row.lowstockthreshold == null || String(row.lowstockthreshold).trim() === ''
        ? undefined
        : Number(row.lowstockthreshold);
      if (lowStockThreshold !== undefined && (!Number.isInteger(lowStockThreshold) || lowStockThreshold < 0)) {
        throw new Error('lowStockThreshold must be a non-negative integer');
      }
      const variant = await ProductVariant.findOne({ sku });
      if (!variant) throw new Error(`Unknown SKU "${sku}"`);
      const product = await Product.findById(variant.product).select('name');
      const reason = String(row.reason || 'Inventory CSV import').trim();
      if (reason.length < 2) throw new Error('reason must contain at least 2 characters');
      seenSkus.set(sku, rowNum);
      preview.push({
        row: rowNum, sku, productName: product?.name || '', previousStock: variant.stock, stock,
        lowStockThreshold: lowStockThreshold ?? variant.lowStockThreshold, reason,
      });

      if (!dryRun) {
        await withOptionalTransaction(async session => {
          const variantQuery = ProductVariant.findOne({ sku });
          if (session) variantQuery.session(session);
          const current = await variantQuery;
          if (!current) throw new HttpError(409, `SKU "${sku}" no longer exists`);
          const updated = await ProductVariant.findOneAndUpdate(
            { _id: current._id, stock: current.stock },
            { $set: { stock, ...(lowStockThreshold !== undefined ? { lowStockThreshold } : {}) } },
            { new: true, ...(session ? { session } : {}) }
          );
          if (!updated) throw new HttpError(409, `Stock for SKU "${sku}" changed during import`);
          if (current.stock !== stock) {
            await InventoryMovement.create([{
              product: current.product, variant: current._id, sku,
              previousQuantity: current.stock, newQuantity: stock, delta: stock - current.stock,
              reason, type: 'correction', actor: req.user._id, note: `Inventory CSV row ${rowNum}`,
            }], session ? { session } : {});
          }
        });
        importedRows++;
      }
    } catch (error) {
      errors.push({ row: rowNum, sku, message: error.message });
    }
  }

  if (!dryRun) {
    await ActivityLog.create({
      actor: req.user._id, action: 'inventory_csv_import', entityType: 'ProductVariant', entityId: '',
      summary: `Inventory CSV: ${importedRows} imported, ${skipped.length} skipped, ${errors.length} failed`,
    });
  }
  res.json({
    success: true,
    dryRun,
    summary: { totalRows: records.length, readyRows: preview.length, importedRows, skippedRows: skipped.length, failedRows: errors.length },
    preview: preview.slice(0, 100),
    errors,
    skipped,
  });
}
