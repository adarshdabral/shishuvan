import { z } from 'zod';
import mongoose from 'mongoose';
import { Product } from '../models/Product.js';
import { ProductVariant } from '../models/ProductVariant.js';
import { Category } from '../models/Category.js';
import { Review } from '../models/Review.js';
import { CarouselItem, FAQ, Testimonial, FeaturedProduct } from '../models/Content.js';
import { HttpError } from '../utils/httpError.js';
import { getActiveAutomaticDiscountForItem } from '../services/discountService.js';
import { getStoreSettings, toPublicSettings } from '../services/settingsService.js';
import { getPublicHomeContent } from '../services/homeContentService.js';
import {
  AGE_GROUPS,
  AGE_GROUP_LABELS,
  AGE_GROUP_RANGES,
  ALL_AGES_LABEL,
  getAdditionalAgeGroupLabels,
  normalizeAgeGroupSelection,
} from '../lib/ageGroups.js';

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Legacy labels like "0-3 months" map to their predefined global age group.
const LEGACY_AGE_ALIASES = {
  '0-3 months': '0–3M',
  '3-6 months': '3–6M',
  '6-9 months': '6–9M',
  '6-12 months': '6–12M',
  '9-12 months': '9–12M',
  '12-18 months': '12–18M',
  '18-24 months': '18–24M',
  '1-2 years': '1–2Y',
  '2-3 years': '2–3Y',
  '3-5 years': '3–5Y',
};

function normalizeAgeGroups(value) {
  if (!value) return [];
  const raw = Array.isArray(value) ? value : String(value).split(',');
  const labels = raw.map((v) => {
    const s = String(v).trim();
    return LEGACY_AGE_ALIASES[s.toLowerCase()] || s;
  });
  return normalizeAgeGroupSelection(labels);
}

function parseAgeGroup(label) {
  return AGE_GROUP_RANGES[label] || null;
}

export async function listCategories(_req, res) {
  const categories = await Category.find({ isActive: true }).sort({ sortOrder: 1, name: 1 });
  res.json({ success: true, categories });
}

export async function listProducts(req, res) {
  const {
    q, category, gender, ageGroup, minPrice, maxPrice, inStock, sort = 'featured', page = '1', limit = '12'
  } = req.query;

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(50, Math.max(1, parseInt(limit, 10) || 12));
  const skip = (pageNum - 1) * limitNum;

  // Inactive and archived products never appear publicly.
  const productMatch = { isActive: true, isArchived: { $ne: true } };
  if (category) {
    if (mongoose.isValidObjectId(category)) productMatch.category = new mongoose.Types.ObjectId(category);
    else {
      const cat = await Category.findOne({ slug: category.toLowerCase() });
      if (cat) productMatch.category = cat._id;
      else return res.json({ success: true, products: [], total: 0, page: pageNum, pages: 0 });
    }
  }
  if (gender && ['boys', 'girls', 'unisex'].includes(gender)) productMatch.gender = gender;

  // Search by product fields OR by any variant attribute/SKU (returning the parent product once).
  if (q) {
    const rx = new RegExp(escapeRegex(String(q).trim()), 'i');
    const matchingVariantProducts = await ProductVariant.distinct('product', {
      isActive: true,
      $or: [{ sku: rx }, { ageGroupLabel: rx }, { 'attributes.key': rx }, { 'attributes.value': rx }],
    });
    productMatch.$or = [
      { name: rx }, { description: rx }, { shortDescription: rx }, { tags: rx },
      { _id: { $in: matchingVariantProducts } },
    ];
  }

  // Variant match (age/price/stock). Age filter affects which variant is shown/priced.
  const variantMatch = { isActive: true };
  const requestedAgeGroups = normalizeAgeGroups(ageGroup);
  const rawAge = ageGroup ? (Array.isArray(ageGroup) ? ageGroup.join(',') : String(ageGroup)).trim() : '';
  const universalOnly = requestedAgeGroups.length === 1 && requestedAgeGroups[0] === ALL_AGES_LABEL;
  const customAgeGroups = requestedAgeGroups.filter((label) => !AGE_GROUP_RANGES[label]);
  let ageVariantExpr = null;
  if (requestedAgeGroups.length) {
    // Global age groups are structured product attributes; support multiple selections.
    // Products marked "All Ages" always match, regardless of their variant ranges.
    if (!universalOnly) {
      const ageGroupQuery = {
        $or: [{
          ageGroups: {
            $in: [
              ...requestedAgeGroups.map((label) => AGE_GROUP_LABELS.includes(label)
                ? label
                : new RegExp(`^${escapeRegex(label)}$`, 'i')),
              ALL_AGES_LABEL,
            ],
          },
        }],
      };
      if (customAgeGroups.length) {
        const matchingLegacyVariantProducts = await ProductVariant.distinct('product', {
          isActive: true,
          ageGroupLabel: { $in: customAgeGroups.map((label) => new RegExp(`^${escapeRegex(label)}$`, 'i')) },
        });
        if (matchingLegacyVariantProducts.length) {
          ageGroupQuery.$or.push({ _id: { $in: matchingLegacyVariantProducts } });
        }
      }
      if (productMatch.$or) {
        productMatch.$and = [{ $or: productMatch.$or }, ageGroupQuery];
        delete productMatch.$or;
      } else {
        Object.assign(productMatch, ageGroupQuery);
      }
      const ranges = requestedAgeGroups.map(parseAgeGroup).filter(Boolean);
      if (ranges.length || customAgeGroups.length) {
        const customProductTagExpr = customAgeGroups.length
          ? {
            $gt: [{
              $size: {
                $filter: {
                  input: '$$productAges',
                  as: 'age',
                  cond: {
                    $or: customAgeGroups.map((label) => ({
                      $regexMatch: { input: '$$age', regex: `^${escapeRegex(label)}$`, options: 'i' },
                    })),
                  },
                },
              },
            }, 0],
          }
          : null;
        ageVariantExpr = {
          $or: [
            { $in: [ALL_AGES_LABEL, '$$productAges'] },
            ...(customProductTagExpr ? [customProductTagExpr] : []),
            ...customAgeGroups.map((label) => ({
              $regexMatch: { input: { $ifNull: ['$ageGroupLabel', ''] }, regex: `^${escapeRegex(label)}$`, options: 'i' },
            })),
            ...ranges.map((r) => ({ $and: [
              { $lte: ['$minAgeMonths', r.max] },
              { $gte: ['$maxAgeMonths', r.min] },
            ] })),
          ],
        };
      }
    }
  } else if (rawAge) {
    // Unknown legacy label: fall back to an exact variant label match.
    variantMatch.ageGroupLabel = new RegExp(`^${escapeRegex(rawAge)}$`, 'i');
  }
  if (inStock === 'true') variantMatch.stock = { $gt: 0 };

  // We need products that have at least one matching variant.
  // Also compute display price from matching variant(s).
  const pipeline = [
    { $match: productMatch },
    { $lookup: { from: 'categories', localField: 'category', foreignField: '_id', as: 'category' } },
    { $unwind: '$category' },
    { $lookup: {
        from: 'productvariants',
        let: { pid: '$_id', productAges: { $ifNull: ['$ageGroups', []] }, universalOnly: universalOnly },
        pipeline: [
          { $match: { $expr: { $and: [
            { $eq: ['$product', '$$pid'] },
            ...(ageVariantExpr ? [ageVariantExpr] : []),
          ] }, ...variantMatch } },
          { $sort: { price: 1 } }
        ],
        as: 'matchingVariants'
    }},
    { $match: { 'matchingVariants.0': { $exists: true } } },
  ];

  // Price filter applies to the effective matching variant price.
  // We'll compute minMatchingPrice after.
  pipeline.push({
    $addFields: {
      displayVariant: { $first: '$matchingVariants' },
      minMatchingPrice: { $min: '$matchingVariants.price' },
      maxMatchingPrice: { $max: '$matchingVariants.price' },
      totalStock: { $sum: '$matchingVariants.stock' },
    }
  });

  const priceMatch = {};
  if (minPrice !== undefined && minPrice !== '') priceMatch.minMatchingPrice = { ...(priceMatch.minMatchingPrice || {}), $gte: Number(minPrice) };
  if (maxPrice !== undefined && maxPrice !== '') {
    // show if any matching variant is within range; use minMatchingPrice <= maxPrice as inclusive display rule
    priceMatch.minMatchingPrice = { ...(priceMatch.minMatchingPrice || {}), $lte: Number(maxPrice) };
  }
  if (Object.keys(priceMatch).length) pipeline.push({ $match: priceMatch });

  const sortMap = {
    price_asc: { minMatchingPrice: 1, createdAt: -1 },
    price_desc: { minMatchingPrice: -1, createdAt: -1 },
    newest: { createdAt: -1 },
    best_selling: { totalSold: -1, createdAt: -1 },
    featured: { isFeatured: -1, totalSold: -1, createdAt: -1 },
    popularity: { totalSold: -1, reviewCount: -1, createdAt: -1 },
  };
  pipeline.push({ $sort: sortMap[sort] || sortMap.featured });

  const countPipeline = [...pipeline, { $count: 'total' }];
  const [countRes, products] = await Promise.all([
    Product.aggregate(countPipeline),
    Product.aggregate([...pipeline, { $skip: skip }, { $limit: limitNum }, {
      $project: {
        name: 1, slug: 1, shortDescription: 1, description: 1, gender: 1, images: 1, isFeatured: 1,
        ageGroups: 1, specifications: 1,
        averageRating: 1, reviewCount: 1, totalSold: 1, createdAt: 1,
        category: { _id: '$category._id', name: '$category.name', slug: '$category.slug' },
        displayVariant: 1,
        matchingVariants: { $map: { input: '$matchingVariants', as: 'v', in: {
          _id: '$$v._id', sku: '$$v.sku', ageGroupLabel: '$$v.ageGroupLabel', minAgeMonths: '$$v.minAgeMonths', maxAgeMonths: '$$v.maxAgeMonths',
          price: '$$v.price', discountedPrice: '$$v.discountedPrice', stock: '$$v.stock', attributes: '$$v.attributes'
        } } },
        minMatchingPrice: 1, totalStock: 1
      }
    }])
  ]);

  const total = countRes[0]?.total || 0;
  res.json({
    success: true,
    products,
    total,
    page: pageNum,
    pages: Math.ceil(total / limitNum),
    filtersApplied: {
      ageGroup: requestedAgeGroups.length ? requestedAgeGroups : (rawAge || null),
      gender: gender || null,
      category: category || null,
    }
  });
}

export async function getProductBySlug(req, res) {
  const { slug } = req.params;
  const product = await Product.findOne({ slug, isActive: true, isArchived: { $ne: true } }).populate('category');
  if (!product) throw new HttpError(404, 'Product not found');
  // Older products created before global age groups existed may have no ageGroups array.
  if (!Array.isArray(product.ageGroups)) product.ageGroups = [];
  const requestedAge = req.query.ageGroup ? normalizeAgeGroups(req.query.ageGroup) : [];
  const variants = await ProductVariant.find({ product: product._id, isActive: true }).sort({ minAgeMonths: 1, price: 1 });
  const [reviews, ratingGroups] = await Promise.all([
    Review.find({ product: product._id, isApproved: true })
      .populate('user', 'name')
      .sort({ createdAt: -1 })
      .limit(20),
    Review.aggregate([
      { $match: { product: product._id, isApproved: true } },
      { $group: { _id: '$rating', count: { $sum: 1 }, ratingTotal: { $sum: '$rating' } } },
    ]),
  ]);
  const reviewCount = ratingGroups.reduce((total, group) => total + group.count, 0);
  const ratingBreakdown = Array.from({ length: 5 }, (_, index) => {
    const rating = index + 1;
    return { rating, count: ratingGroups.find(group => group._id === rating)?.count || 0 };
  });
  const reviewSummary = {
    count: reviewCount,
    average: reviewCount
      ? ratingGroups.reduce((total, group) => total + group.ratingTotal, 0) / reviewCount
      : 0,
    breakdown: ratingBreakdown,
  };
  const related = await Product.find({ _id: { $ne: product._id }, category: product.category._id, isActive: true, isArchived: { $ne: true } })
    .limit(4)
    .select('name slug images gender averageRating reviewCount');
  // attach effective pricing hint for each variant
  const variantsWithPricing = await Promise.all(variants.map(async (v) => {
    const pricing = await getActiveAutomaticDiscountForItem({ product, variant: v });
    return { ...v.toObject(), effectivePrice: pricing.unitPrice, discountName: pricing.discountName };
  }));
  const productHasSelectedCustomAge = requestedAge.some((label) =>
    !AGE_GROUP_RANGES[label] && product.ageGroups.some((age) => age.toLowerCase() === label.toLowerCase())
  );
  const effectiveVariants = !product.ageGroups.includes(ALL_AGES_LABEL)
    && requestedAge.length
    && !productHasSelectedCustomAge
    ? variantsWithPricing.filter((v) => requestedAge.some((label) => {
        const range = parseAgeGroup(label);
        return range
          ? v.minAgeMonths <= range.max && v.maxAgeMonths >= range.min
          : v.ageGroupLabel?.toLowerCase() === label.toLowerCase();
      }))
    : variantsWithPricing;

  res.json({
    success: true,
    product,
    variants: effectiveVariants.length ? effectiveVariants : variantsWithPricing,
    reviews,
    reviewSummary,
    related,
  });
}

export async function getLandingContent(_req, res) {
  const [carousel, testimonials, faqs, featured] = await Promise.all([
    CarouselItem.find({ isActive: true }).sort({ sortOrder: 1, createdAt: -1 }),
    Testimonial.find({ isActive: true }).sort({ sortOrder: 1, createdAt: -1 }),
    FAQ.find({ isActive: true }).sort({ sortOrder: 1, createdAt: -1 }),
    FeaturedProduct.find({ isActive: true }).sort({ sortOrder: 1, createdAt: -1 }).populate({
      path: 'product',
      populate: { path: 'category' }
    }),
  ]);
  // attach display price (min variant effective) for featured products
  const featuredWithPrice = await Promise.all(featured.filter(f => f.product && f.product.isActive && !f.product.isArchived).map(async (f) => {
    const variants = await ProductVariant.find({ product: f.product._id, isActive: true }).sort({ price: 1 });
    const first = variants[0];
    let displayPrice = null;
    let displayAgeGroup = null;
    let effectivePrice = null;
    if (first) {
      const pricing = await getActiveAutomaticDiscountForItem({ product: f.product, variant: first });
      displayPrice = pricing.unitPrice;
      effectivePrice = pricing.unitPrice;
      displayAgeGroup = first.ageGroupLabel;
    }
    return {
      ...f.toObject(),
      displayPrice,
      displayAgeGroup,
      variantCount: variants.length,
      product: {
        ...f.product.toObject(),
        displayVariant: first ? { ...first.toObject(), effectivePrice } : null,
      },
    };
  }));
  const home = await getPublicHomeContent();
  res.json({ success: true, home, carousel, testimonials, faqs, featuredProducts: featuredWithPrice });
}

export async function getPublicSettings(_req, res) {
  const settings = await getStoreSettings();
  res.json({ success: true, settings: toPublicSettings(settings) });
}

export async function getFilterMeta(_req, res) {
  const [categories, priceAgg, storedAgeGroups] = await Promise.all([
    Category.find({ isActive: true }).sort({ sortOrder: 1, name: 1 }).select('name slug image sortOrder'),
    ProductVariant.aggregate([
      { $match: { isActive: true } },
      { $lookup: { from: 'products', localField: 'product', foreignField: '_id', as: 'product' } },
      { $match: { 'product.0.isActive': true, 'product.0.isArchived': { $ne: true } } },
      { $group: { _id: null, minPrice: { $min: '$price' }, maxPrice: { $max: '$price' } } }
    ]),
    Product.distinct('ageGroups', { isActive: true, isArchived: { $ne: true } }),
  ]);
  const selectableAgeGroups = [...AGE_GROUP_LABELS, ...getAdditionalAgeGroupLabels(storedAgeGroups)];
  res.json({
    success: true,
    categories,
    ageGroups: AGE_GROUPS,
    predefinedAgeGroups: AGE_GROUPS.map((g) => g.label),
    allAgesLabel: ALL_AGES_LABEL,
    selectableAgeGroups,
    priceRange: priceAgg[0] || { minPrice: 0, maxPrice: 0 },
    genders: ['boys', 'girls', 'unisex'],
  });
}
