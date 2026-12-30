import dotenv from 'dotenv';
dotenv.config();
import mongoose from 'mongoose';
import path from 'path';
import { fileURLToPath } from 'url';
import { connectDb } from '../config/db.js';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { Category } from '../models/Category.js';
import { Product } from '../models/Product.js';
import { ProductVariant } from '../models/ProductVariant.js';
import { CarouselItem, FAQ, Testimonial, FeaturedProduct, HomeContent } from '../models/Content.js';
import { DEFAULT_HOME_CONTENT } from '../config/defaultHomeContent.js';
import { Coupon } from '../models/Coupon.js';
import { Settings, DEFAULT_STORE_SETTINGS } from '../models/Settings.js';

async function upsertUser({ name, username, email, password, role }) {
  const existing = await User.findOne({ email: email.toLowerCase() }).select('+password');
  if (existing) {
    console.log(`Seed: ${role} ${email} already exists - skipping (no password reset).`);
    return existing;
  }
  const user = await User.create({ name, username, email: email.toLowerCase(), password, role, isActive: true });
  console.log(`Seed: created ${role} ${email}`);
  return user;
}

export async function runSeed({ disconnect = true } = {}) {
  if (env.nodeEnv === 'production' && process.env.ALLOW_SEED !== 'true') {
    console.log('Seed script is disabled in production. Set NODE_ENV=development to seed development data.');
    return false;
  }

  await connectDb();

  // Users
  const admin = await upsertUser({
    name: 'Shishuvan Admin',
    username: env.adminSeedUsername,
    email: env.adminSeedEmail,
    password: env.adminSeedPassword,
    role: 'admin',
  });
  const customer = await upsertUser({
    name: 'Test Customer',
    username: env.customerSeedUsername,
    email: env.customerSeedEmail,
    password: env.customerSeedPassword,
    role: 'customer',
  });

  // Categories
  const catDefs = [
    { name: 'Baby Clothing', slug: 'baby-clothing', description: 'Soft, comfortable clothing for babies and toddlers.' },
    { name: 'Baby Skincare', slug: 'baby-skincare', description: 'Gentle skincare essentials made for delicate baby skin.' },
    { name: 'Feeding Essentials', slug: 'feeding-essentials', description: 'Safe feeding products for every stage.' },
    { name: 'Baby Accessories', slug: 'baby-accessories', description: 'Everyday accessories for comfort and care.' },
  ];
  const categories = {};
  for (const c of catDefs) {
    let cat = await Category.findOne({ slug: c.slug });
    if (!cat) { cat = await Category.create(c); console.log(`Seed: created category ${c.name}`); }
    categories[c.slug] = cat;
  }

  // Products + variants
  const productsDef = [
    {
      name: 'ABC Babycare Product',
      slug: 'abc-babycare-product',
      description: 'A gentle, parent-trusted babycare essential designed for comfort through growing stages. Soft on delicate skin and easy to use every day.',
      shortDescription: 'Gentle babycare essential for growing stages.',
      category: categories['baby-clothing']._id,
      gender: 'unisex',
      images: [
        { url: 'https://images.unsplash.com/photo-1522771930-78848d9293e8?auto=format&fit=crop&w=1200&q=80', alt: 'ABC Babycare Product', isPrimary: true, sortOrder: 0 },
        { url: 'https://images.unsplash.com/photo-1515488042361-ee00e0ddd4e4?auto=format&fit=crop&w=1200&q=80', alt: 'Babycare product detail', isPrimary: false, sortOrder: 1 },
      ],
      specifications: [{ key: 'Material', value: 'Soft cotton blend' }, { key: 'Care', value: 'Machine wash gentle' }],
      tags: ['baby', 'clothing', 'comfort', 'abc'],
      isActive: true,
      isFeatured: true,
      variants: [
        { sku: 'ABC-02', ageGroupLabel: '2-6 months', minAgeMonths: 2, maxAgeMonths: 6, price: 345, discountedPrice: null, stock: 20, lowStockThreshold: 5 },
        { sku: 'ABC-12', ageGroupLabel: '1-2 years', minAgeMonths: 12, maxAgeMonths: 24, price: 250, discountedPrice: null, stock: 10, lowStockThreshold: 3 },
        { sku: 'ABC-34', ageGroupLabel: '3-4 years', minAgeMonths: 36, maxAgeMonths: 48, price: 123, discountedPrice: null, stock: 15, lowStockThreshold: 3 },
      ]
    },
    {
      name: 'CloudSoft Cotton Onesie',
      slug: 'cloudsoft-cotton-onesie',
      description: 'Breathable cotton onesie made for everyday comfort. Designed with easy snaps for quick changes.',
      shortDescription: 'Breathable everyday cotton onesie.',
      category: categories['baby-clothing']._id,
      gender: 'unisex',
      images: [{ url: 'https://images.unsplash.com/photo-1522771930-78848d9293e8?auto=format&fit=crop&w=1200&q=80', alt: 'Cotton onesie', isPrimary: true, sortOrder: 0 }],
      specifications: [{ key: 'Fabric', value: '100% cotton' }, { key: 'Closure', value: 'Snap buttons' }],
      tags: ['onesie', 'cotton', 'clothing'],
      isActive: true, isFeatured: true,
      variants: [
        { sku: 'CSO-03', ageGroupLabel: '0-3 months', minAgeMonths: 0, maxAgeMonths: 3, price: 399, discountedPrice: 349, stock: 25, lowStockThreshold: 5 },
        { sku: 'CSO-36', ageGroupLabel: '3-6 months', minAgeMonths: 3, maxAgeMonths: 6, price: 449, discountedPrice: 399, stock: 18, lowStockThreshold: 5 },
        { sku: 'CSO-612', ageGroupLabel: '6-12 months', minAgeMonths: 6, maxAgeMonths: 12, price: 499, discountedPrice: null, stock: 12, lowStockThreshold: 4 },
      ]
    },
    {
      name: 'Gentle Baby Lotion',
      slug: 'gentle-baby-lotion',
      description: 'A mild moisturizing lotion for baby\'s daily care routine. Formulated for delicate skin. Always follow manufacturer instructions and patch-test as appropriate.',
      shortDescription: 'Mild daily moisturizer for delicate skin.',
      category: categories['baby-skincare']._id,
      gender: 'unisex',
      images: [{ url: 'https://images.unsplash.com/photo-1515488042361-ee00e0ddd4e4?auto=format&fit=crop&w=1200&q=80', alt: 'Baby lotion', isPrimary: true, sortOrder: 0 }],
      specifications: [{ key: 'Quantity', value: '200ml' }, { key: 'Usage', value: 'External use only. Follow label instructions.' }],
      tags: ['lotion', 'skincare', 'gentle'],
      isActive: true, isFeatured: false,
      variants: [
        { sku: 'GBL-200', ageGroupLabel: '0-3 months', minAgeMonths: 0, maxAgeMonths: 3, price: 299, discountedPrice: 279, stock: 30, lowStockThreshold: 5 },
        { sku: 'GBL-200B', ageGroupLabel: '3-6 months', minAgeMonths: 3, maxAgeMonths: 6, price: 299, discountedPrice: 279, stock: 30, lowStockThreshold: 5 },
      ]
    },
    {
      name: 'SoftGrip Feeding Bottle',
      slug: 'softgrip-feeding-bottle',
      description: 'Easy-hold feeding bottle designed for comfortable feeding. Check product packaging for material and care details.',
      shortDescription: 'Easy-hold bottle for comfortable feeding.',
      category: categories['feeding-essentials']._id,
      gender: 'unisex',
      images: [{ url: 'https://images.unsplash.com/photo-1584839404042-8bc21d240e91?auto=format&fit=crop&w=1200&q=80', alt: 'Feeding bottle', isPrimary: true, sortOrder: 0 }],
      specifications: [{ key: 'Material', value: 'BPA-free plastic (per manufacturer)' }, { key: 'Capacity', value: '250ml' }],
      tags: ['feeding', 'bottle'],
      isActive: true, isFeatured: true,
      variants: [
        { sku: 'SFB-250-03', ageGroupLabel: '0-3 months', minAgeMonths: 0, maxAgeMonths: 3, price: 349, discountedPrice: null, stock: 40, lowStockThreshold: 8 },
        { sku: 'SFB-250-36', ageGroupLabel: '3-6 months', minAgeMonths: 3, maxAgeMonths: 6, price: 349, discountedPrice: null, stock: 35, lowStockThreshold: 8 },
        { sku: 'SFB-250-612', ageGroupLabel: '6-12 months', minAgeMonths: 6, maxAgeMonths: 12, price: 399, discountedPrice: 369, stock: 20, lowStockThreshold: 5 },
      ]
    },
    {
      name: 'Cozy Knit Booties',
      slug: 'cozy-knit-booties',
      description: 'Warm knit booties to keep little feet cozy. Soft, lightweight, and adorable.',
      shortDescription: 'Warm knit booties for little feet.',
      category: categories['baby-accessories']._id,
      gender: 'unisex',
      images: [{ url: 'https://images.unsplash.com/photo-1519689680058-324335c77eba?auto=format&fit=crop&w=1200&q=80', alt: 'Baby booties', isPrimary: true, sortOrder: 0 }],
      specifications: [{ key: 'Material', value: 'Soft knit' }],
      tags: ['booties', 'accessories', 'knit'],
      isActive: true, isFeatured: false,
      variants: [
        { sku: 'CKB-03', ageGroupLabel: '0-3 months', minAgeMonths: 0, maxAgeMonths: 3, price: 249, discountedPrice: null, stock: 15, lowStockThreshold: 3 },
        { sku: 'CKB-36', ageGroupLabel: '3-6 months', minAgeMonths: 3, maxAgeMonths: 6, price: 279, discountedPrice: null, stock: 10, lowStockThreshold: 3 },
      ]
    }
  ];

  for (const p of productsDef) {
    let product = await Product.findOne({ slug: p.slug });
    if (!product) {
      const { variants, ...productData } = p;
      product = await Product.create(productData);
      console.log(`Seed: created product ${product.name}`);
      for (const v of variants) {
        const exists = await ProductVariant.findOne({ sku: v.sku });
        if (!exists) await ProductVariant.create({ ...v, product: product._id, isActive: true });
      }
    } else {
      // ensure variants exist (idempotent)
      for (const v of p.variants) {
        const exists = await ProductVariant.findOne({ sku: v.sku });
        if (!exists) await ProductVariant.create({ ...v, product: product._id, isActive: true });
      }
    }
  }

  // Featured products
  const featuredSlugs = ['abc-babycare-product', 'cloudsoft-cotton-onesie', 'softgrip-feeding-bottle'];
  for (let i = 0; i < featuredSlugs.length; i++) {
    const prod = await Product.findOne({ slug: featuredSlugs[i] });
    if (prod) {
      await FeaturedProduct.updateOne({ product: prod._id }, { $set: { product: prod._id, sortOrder: i, isActive: true } }, { upsert: true });
    }
  }

  // CMS
  const carouselCount = await CarouselItem.countDocuments();
  if (carouselCount === 0) {
    await CarouselItem.insertMany([
      { title: 'Gentle care for every little stage', subtitle: 'Shop trusted baby essentials by age, need, and comfort.', imageUrl: '/images/ref/camp-0.png', ctaText: 'Shop Baby Essentials', ctaLink: '/shop', sortOrder: 0, isActive: true },
      { title: 'Soft clothing, happy babies', subtitle: 'Age-wise fits that grow with your little one.', imageUrl: '/images/ref/camp-1.png', ctaText: 'Explore Clothing', ctaLink: '/shop?category=baby-clothing', sortOrder: 1, isActive: true },
    ]);
    console.log('Seed: created carousel items');
  }

  const faqCount = await FAQ.countDocuments();
  if (faqCount === 0) {
    await FAQ.insertMany([
      { question: 'How do I choose the right age variant?', answer: 'Use the age filter on the shop page or select the age option on a product page. Each variant shows its own price and availability for that age range.', sortOrder: 0, isActive: true },
      { question: 'Is online payment available?', answer: 'Yes. You can pay securely at checkout using UPI, cards, net banking or wallets. Your payment is verified before we confirm and dispatch your order.', sortOrder: 1, isActive: true },
      { question: 'Can I return or exchange a product?', answer: 'Please review the product details and contact Shishuvan Store support for assistance with order-specific concerns.', sortOrder: 2, isActive: true },
    ]);
    console.log('Seed: created FAQs');
  }

  const testimonialCount = await Testimonial.countDocuments();
  if (testimonialCount === 0) {
    await Testimonial.insertMany([
      { customerName: 'A happy parent', title: 'Thoughtful and gentle', message: 'The age-wise options made it so easy to find the right fit for my baby. Beautiful quality and calm shopping experience.', rating: 5, sortOrder: 0, isActive: true },
      { customerName: 'Neha S.', title: 'Easy to shop', message: 'I loved how clearly the products were organized by age. Checkout was simple and the details were clear.', rating: 5, sortOrder: 1, isActive: true },
    ]);
    console.log('Seed: created testimonials');
  }

  // Homepage content singleton (idempotent; never overwrites admin edits)
  const homeCount = await HomeContent.countDocuments({ key: 'home' });
  if (homeCount === 0) {
    await HomeContent.create({ key: 'home', content: DEFAULT_HOME_CONTENT, revision: 1 });
    console.log('Seed: created default homepage content');
  }

  // Store settings for pre-checkout extras (idempotent)
  await Settings.findOneAndUpdate(
    { key: 'store' },
    { $setOnInsert: { key: 'store', ...DEFAULT_STORE_SETTINGS } },
    { upsert: true }
  );
  console.log('Seed: ensured store settings');

  // Sample coupon
  const couponExists = await Coupon.findOne({ code: 'WELCOME10' });
  if (!couponExists) {
    await Coupon.create({
      code: 'WELCOME10', description: '10% off on orders above ₹500 (max ₹200)', type: 'percentage', value: 10, minOrderValue: 500, maxDiscountAmount: 200,
      isActive: true, usageLimit: 500, perCustomerLimit: 1
    });
    console.log('Seed: created coupon WELCOME10');
  }

  // Derive global age groups from seeded variants for untagged products only.
  const { deriveAgeGroupsFromVariants } = await import('../lib/ageGroups.js');
  const untagged = await Product.find({ $or: [{ ageGroups: { $size: 0 } }, { ageGroups: { $exists: false } }] });
  for (const product of untagged) {
    const variants = await ProductVariant.find({ product: product._id, isActive: true });
    const labels = deriveAgeGroupsFromVariants(variants);
    if (labels.length) {
      product.ageGroups = labels;
      product.ageGroupSource = 'derived';
      await product.save();
    }
  }

  console.log('\nSeed complete.');
  console.log('--- Development credentials ---');
  console.log(`Admin: ${env.adminSeedEmail} / ${env.adminSeedPassword}`);
  console.log(`Customer: ${env.customerSeedEmail} / ${env.customerSeedPassword}`);
  console.log('Change these before production deployment.');

  if (disconnect) await mongoose.disconnect();
  return true;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runSeed().then((ok) => {
    process.exit(ok ? 0 : 1);
  }).catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
}
