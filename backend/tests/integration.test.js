import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';

// Configure isolated local MongoDB before importing app modules.
const DB_PORT = 27099;
const TEST_MEDIA_DIR = path.join(os.tmpdir(), `shishuvan-media-integration-${process.pid}`);
const RUN_LIVE_R2_MEDIA_TEST = process.env.RUN_R2_MEDIA_INTEGRATION === '1';
const TEST_DB_URI = process.env.TEST_MONGODB_URI;
if (TEST_DB_URI && !['127.0.0.1', 'localhost'].includes(new URL(TEST_DB_URI).hostname)) {
  throw new Error('TEST_MONGODB_URI must point to a local, isolated test MongoDB service');
}
const DB_URI = TEST_DB_URI || `mongodb://127.0.0.1:${DB_PORT}/shishuvan_test`;
const managesMongo = !TEST_DB_URI;
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = DB_URI;
process.env.MEDIA_STORAGE = RUN_LIVE_R2_MEDIA_TEST ? 'r2' : 'local';
process.env.MEDIA_UPLOADS_DIR = TEST_MEDIA_DIR;
process.env.CLIENT_URL = 'http://localhost:3000';
process.env.JWT_ACCESS_SECRET = randomBytes(32).toString('hex');
process.env.JWT_REFRESH_SECRET = randomBytes(32).toString('hex');
process.env.COOKIE_SECURE = 'false';
delete process.env.CASHFREE_ENABLED;

const sleep = ms => new Promise(r => setTimeout(r, ms));
let mongod, server, base, dbpath, models, DEFAULT_HOME_CONTENT;
let mongodSpawnError, mongodExit;
let adminCookie = '', customerCookie = '';
let categoryId, productId, variantId, orderId;
const uploadedFiles = [];

async function req(urlPath, { method = 'GET', json, cookie, headers = {}, body } = {}) {
  const res = await fetch(`${base}${urlPath}`, {
    method,
    headers: {
      ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...headers,
    },
    body: json !== undefined ? JSON.stringify(json) : body,
  });
  const setCookies = res.headers.getSetCookie?.() || [];
  const text = await res.text();
  let data = {};
  try { data = JSON.parse(text); } catch { data = { text }; }
  return { status: res.status, headers: res.headers, data, setCookies };
}

function cookieHeader(setCookies) {
  return setCookies.map(c => c.split(';')[0]).join('; ');
}

before(async () => {
  if (managesMongo) {
    dbpath = fs.mkdtempSync(path.join(os.tmpdir(), 'shishuvan-test-'));
    mongod = spawn('mongod', ['--dbpath', dbpath, '--port', String(DB_PORT), '--bind_ip', '127.0.0.1', '--quiet'], { stdio: 'ignore' });
    mongod.on('error', error => { mongodSpawnError = error; });
    mongod.on('exit', (code, signal) => { mongodExit = { code, signal }; });
  }

  let connected = false;
  let connectionError;
  for (let i = 0; i < 60; i++) {
    try {
      await mongoose.connect(DB_URI, { serverSelectionTimeoutMS: 500 });
      connected = true;
      break;
    } catch (error) {
      connectionError = error;
      if (mongodSpawnError) {
        throw new Error('Could not start local mongod; install MongoDB or set TEST_MONGODB_URI to a local test service', { cause: mongodSpawnError });
      }
      if (mongodExit) {
        throw new Error(`Local mongod exited before becoming ready (code ${mongodExit.code}, signal ${mongodExit.signal})`, { cause: error });
      }
      await sleep(250);
    }
  }
  if (!connected) {
    throw new Error('MongoDB test service did not become ready after 60 attempts', { cause: connectionError });
  }

  const { app } = await import('../src/server.js');
  server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  base = `http://127.0.0.1:${server.address().port}`;

  models = {
    User: (await import('../src/models/User.js')).User,
    Category: (await import('../src/models/Category.js')).Category,
    Product: (await import('../src/models/Product.js')).Product,
    ProductVariant: (await import('../src/models/ProductVariant.js')).ProductVariant,
    Coupon: (await import('../src/models/Coupon.js')).Coupon,
    InventoryMovement: (await import('../src/models/InventoryMovement.js')).InventoryMovement,
    Order: (await import('../src/models/Order.js')).Order,
    Payment: (await import('../src/models/Payment.js')).Payment,
    HomeContent: (await import('../src/models/Content.js')).HomeContent,
    CarouselItem: (await import('../src/models/Content.js')).CarouselItem,
    FAQ: (await import('../src/models/Content.js')).FAQ,
    Testimonial: (await import('../src/models/Content.js')).Testimonial,
    FeaturedProduct: (await import('../src/models/Content.js')).FeaturedProduct,
  };
  DEFAULT_HOME_CONTENT = (await import('../src/config/defaultHomeContent.js')).DEFAULT_HOME_CONTENT;

  const { User, Category, Product, ProductVariant, Coupon, HomeContent, CarouselItem, FAQ, Testimonial, FeaturedProduct } = models;
  await Promise.all([
    User.create({ name: 'Test Admin', username: 'admintest', email: 'admin@test.local', password: 'AdminPass123!', role: 'admin', isActive: true }),
    User.create({ name: 'Test Customer', username: 'custtest', email: 'customer@test.local', password: 'CustomerPass123!', role: 'customer', isActive: true }),
  ]);
  const cat = await Category.create({ name: 'Baby Clothing', slug: 'baby-clothing', isActive: true });
  categoryId = cat._id.toString();
  const product = await Product.create({
    name: 'Integration Romper', slug: 'integration-romper', category: cat._id,
    shortDescription: 'Soft cotton romper', isActive: true, isFeatured: true,
    images: [{ url: '/images/ref/prod-romper.webp' }],
  });
  productId = product._id.toString();
  const variant = await ProductVariant.create({
    product: product._id, sku: 'INT-ROM-12M', ageGroupLabel: '1-2 years',
    minAgeMonths: 12, maxAgeMonths: 24, price: 1890, stock: 10,
  });
  variantId = variant._id.toString();
  await Coupon.create({ code: 'TEST10', type: 'percentage', value: 10, minOrderValue: 100, isActive: true });
  await HomeContent.create({ key: 'home', content: DEFAULT_HOME_CONTENT, revision: 1 });
  await CarouselItem.create({ title: 'Seasonal pick', subtitle: 'Soft layers', imageUrl: '/images/ref/camp-0.png', ctaText: 'Shop now', ctaLink: '/shop', isActive: true });
  await FAQ.create({ question: 'Test question?', answer: 'Test answer.', isActive: true });
  await Testimonial.create({ customerName: 'Test Parent', message: 'Lovely quality', rating: 5, isActive: true });
  await FeaturedProduct.create({ product: product._id, isActive: true, sortOrder: 0 });
});

async function stopMongo() {
  if (!mongod || mongodSpawnError || mongod.exitCode !== null || mongod.signalCode !== null) return;

  await new Promise((resolve, reject) => {
    let killTimer;
    let exitTimer;
    const cleanup = () => {
      clearTimeout(killTimer);
      clearTimeout(exitTimer);
      mongod.removeListener('exit', onExit);
    };
    const onExit = () => {
      cleanup();
      resolve();
    };

    mongod.once('exit', onExit);
    killTimer = setTimeout(() => {
      try {
        if (!mongod.kill('SIGKILL')) return onExit();
        exitTimer = setTimeout(() => {
          cleanup();
          reject(new Error('Local mongod did not exit after SIGKILL'));
        }, 5000);
      } catch (error) {
        cleanup();
        reject(error);
      }
    }, 5000);
    killTimer.unref();

    try {
      if (!mongod.kill('SIGTERM')) onExit();
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}

after(async () => {
  try {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
      });
    }
  } finally {
    try {
      if (mongoose.connection.readyState) await mongoose.disconnect();
    } finally {
      try {
        await stopMongo();
      } finally {
        for (const file of uploadedFiles) fs.rmSync(file, { force: true });
        if (dbpath) fs.rmSync(dbpath, { recursive: true, force: true });
        fs.rmSync(TEST_MEDIA_DIR, { recursive: true, force: true });
      }
    }
  }
});

test('health and readiness endpoints report database state', async () => {
  const health = await req('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.status, 'ok');
  const ready = await req('/api/health/ready');
  assert.equal(ready.status, 200);
  assert.equal(ready.data.db, 'connected');
});

test('auth cookies are HttpOnly + SameSite, session persists/refreshes, and RBAC blocks unauthenticated/non-admin access', async () => {
  const adminLogin = await req('/api/auth/login', {
    method: 'POST', json: { identifier: 'admin@test.local', password: 'AdminPass123!' },
  });
  assert.equal(adminLogin.status, 200);
  assert.ok(adminLogin.setCookies.some(c => /accessToken=/.test(c) && /HttpOnly/i.test(c) && /SameSite=Lax/i.test(c)));
  assert.ok(adminLogin.setCookies.some(c => /refreshToken=/.test(c) && /HttpOnly/i.test(c) && /SameSite=Lax/i.test(c)));
  assert.ok(adminLogin.setCookies.some(c => /shishuvan_session=1/.test(c) && !/HttpOnly/i.test(c)));
  adminCookie = cookieHeader(adminLogin.setCookies);

  const me = await req('/api/auth/me', { cookie: adminCookie });
  assert.equal(me.status, 200);
  assert.equal(me.data.user.email, 'admin@test.local');

  const refreshed = await req('/api/auth/refresh', { method: 'POST', cookie: adminCookie });
  assert.equal(refreshed.status, 200);
  const rotatedCookie = cookieHeader(refreshed.setCookies);
  assert.ok(rotatedCookie.includes('accessToken='));
  const meAfterRefresh = await req('/api/auth/me', { cookie: rotatedCookie });
  assert.equal(meAfterRefresh.status, 200);
  adminCookie = rotatedCookie;

  const custLogin = await req('/api/auth/login', {
    method: 'POST', json: { identifier: 'customer@test.local', password: 'CustomerPass123!' },
  });
  assert.equal(custLogin.status, 200);
  customerCookie = cookieHeader(custLogin.setCookies);

  assert.equal((await req('/api/admin/home-content')).status, 401);
  const forbidden = await req('/api/admin/home-content', { cookie: customerCookie });
  assert.equal(forbidden.status, 403);
  assert.equal((await req('/api/orders/checkout', { method: 'POST', cookie: adminCookie, json: {} })).status, 403);

  // logout clears cookies (attributes must match so browser can actually clear them)
  const logout = await req('/api/auth/logout', { method: 'POST', cookie: customerCookie });
  assert.equal(logout.status, 200);
  assert.ok(logout.setCookies.some(c => /accessToken=/.test(c) && /Max-Age=0|Expires=/i.test(c) && /SameSite=Lax/i.test(c)));
  assert.ok(logout.setCookies.some(c => /shishuvan_session=/.test(c) && /Max-Age=0|Expires=/i.test(c)));
  // re-login customer for remaining tests
  const custLogin2 = await req('/api/auth/login', {
    method: 'POST', json: { identifier: 'customer@test.local', password: 'CustomerPass123!' },
  });
  customerCookie = cookieHeader(custLogin2.setCookies);
});

test('landing contract is additive and serves default homepage content', async () => {
  const landing = await req('/api/catalog/landing');
  assert.equal(landing.status, 200);
  assert.equal(landing.data.success, true);
  assert.deepEqual(landing.data.home, DEFAULT_HOME_CONTENT);
  assert.equal(landing.data.carousel.length, 1);
  assert.equal(landing.data.faqs.length, 1);
  assert.equal(landing.data.testimonials.length, 1);
  assert.equal(landing.data.featuredProducts.length, 1);
  assert.equal(landing.data.featuredProducts[0].displayPrice, 1890);
  assert.equal(landing.data.featuredProducts[0].product.displayVariant.effectivePrice, 1890);
});

test('authenticated cart merge validates guest items and combines duplicate variants', async () => {
  const unauthenticated = await req('/api/cart/merge', {
    method: 'POST',
    json: { items: [{ productId, variantId, quantity: 1 }] },
  });
  assert.equal(unauthenticated.status, 401);

  await req('/api/cart', { method: 'DELETE', cookie: customerCookie });
  await req('/api/cart/items', {
    method: 'POST',
    cookie: customerCookie,
    json: { productId, variantId, quantity: 2 },
  });
  const merged = await req('/api/cart/merge', {
    method: 'POST',
    cookie: customerCookie,
    json: {
      items: [
        { productId, variantId, quantity: 3 },
        { productId, variantId, quantity: 1 },
      ],
    },
  });
  assert.equal(merged.status, 200, JSON.stringify(merged.data));
  assert.equal(merged.data.cart.items.length, 1);
  assert.equal(merged.data.cart.items[0].quantity, 6);

  const invalidVariant = await req('/api/cart/merge', {
    method: 'POST',
    cookie: customerCookie,
    json: { items: [{ productId, variantId: '000000000000000000000000', quantity: 1 }] },
  });
  assert.equal(invalidVariant.status, 404);
  assert.equal((await req('/api/cart', { cookie: customerCookie })).data.cart.items[0].quantity, 6);
  await req('/api/cart', { method: 'DELETE', cookie: customerCookie });
});

test('homepage CMS read/update/validation/optimistic concurrency/reset', async () => {
  const initial = await req('/api/admin/home-content', { cookie: adminCookie });
  assert.equal(initial.status, 200);
  assert.equal(initial.data.revision, 1);
  assert.equal(initial.data.content.siteLinks.logoUrl, '');

  const edited = structuredClone(initial.data.content);
  edited.hero.titleAccent = 'Edited from CMS';
  const save = await req('/api/admin/home-content', {
    method: 'PUT', cookie: adminCookie, json: { content: edited, revision: initial.data.revision },
  });
  assert.equal(save.status, 200);
  assert.equal(save.data.revision, 2);
  assert.equal(save.data.content.hero.titleAccent, 'Edited from CMS');

  const landing = await req('/api/catalog/landing');
  assert.equal(landing.data.home.hero.titleAccent, 'Edited from CMS');

  const stale = await req('/api/admin/home-content', {
    method: 'PUT', cookie: adminCookie, json: { content: edited, revision: 1 },
  });
  assert.equal(stale.status, 409);

  const unsafe = structuredClone(edited);
  unsafe.hero.primaryCta.link = 'javascript:alert(1)';
  const rejected = await req('/api/admin/home-content', {
    method: 'PUT', cookie: adminCookie, json: { content: unsafe, revision: 2 },
  });
  assert.equal(rejected.status, 400);
  assert.ok(Array.isArray(rejected.data.details));

  const unsafeLogo = structuredClone(edited);
  unsafeLogo.siteLinks.logoUrl = 'https://example.test/brand.svg';
  const rejectedLogo = await req('/api/admin/home-content', {
    method: 'PUT', cookie: adminCookie, json: { content: unsafeLogo, revision: 2 },
  });
  assert.equal(rejectedLogo.status, 400);
  assert.ok(rejectedLogo.data.details.some(detail => detail.includes('logoUrl')));

  const reset = await req('/api/admin/home-content/reset', { method: 'POST', cookie: adminCookie });
  assert.equal(reset.status, 200);
  assert.equal(reset.data.content.hero.titleAccent, DEFAULT_HOME_CONTENT.hero.titleAccent);
  assert.equal((await req('/api/catalog/landing')).data.home.hero.titleAccent, DEFAULT_HOME_CONTENT.hero.titleAccent);
});

test('upload validates magic bytes and serves immutable cache headers', async () => {
  const fake = new FormData();
  fake.append('file', new Blob(['<script>alert(1)</script>'], { type: 'image/png' }), 'evil.png');
  const bad = await req('/api/admin/uploads/image', { method: 'POST', cookie: adminCookie, body: fake });
  assert.equal(bad.status, 400);

  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
  const good = new FormData();
  good.append('file', new Blob([png], { type: 'image/png' }), 'valid.png');
  const ok = await req('/api/admin/uploads/image', { method: 'POST', cookie: adminCookie, body: good });
  assert.equal(ok.status, 201);
  const imgPath = ok.data.file.path;
  assert.ok(imgPath.startsWith('/uploads/'));
  assert.equal(ok.data.url, imgPath);
  assert.equal(ok.data.file.url, imgPath);
  uploadedFiles.push(path.resolve(process.cwd(), 'uploads', ok.data.file.filename));

  const product = await req('/api/admin/products', {
    method: 'POST',
    cookie: adminCookie,
    json: {
      name: 'Product with uploaded image',
      category: categoryId,
      images: [
        { url: imgPath, alt: 'Uploaded image', isPrimary: true },
        { url: 'https://images.example.test/product.png', alt: 'Remote image' },
      ],
    },
  });
  assert.equal(product.status, 201, JSON.stringify(product.data));
  assert.equal(product.data.product.images[0].url, imgPath);

  const updatedProduct = await req(`/api/admin/products/${product.data.product._id}`, {
    method: 'PUT',
    cookie: adminCookie,
    json: { images: [{ url: imgPath, alt: 'Updated uploaded image' }] },
  });
  assert.equal(updatedProduct.status, 200, JSON.stringify(updatedProduct.data));
  assert.equal(updatedProduct.data.product.images[0].url, imgPath);

  const variant = await req(`/api/admin/products/${product.data.product._id}/variants`, {
    method: 'POST',
    cookie: adminCookie,
    json: {
      sku: 'UPLOADED-IMAGE-SKU',
      ageGroupLabel: '1-2 years',
      minAgeMonths: 12,
      maxAgeMonths: 24,
      price: 1200,
      images: [{ url: imgPath, alt: 'Variant image' }],
    },
  });
  assert.equal(variant.status, 201, JSON.stringify(variant.data));

  const updatedVariant = await req(`/api/admin/variants/${variant.data.variant._id}`, {
    method: 'PUT',
    cookie: adminCookie,
    json: { images: [{ url: imgPath, alt: 'Updated variant image' }] },
  });
  assert.equal(updatedVariant.status, 200, JSON.stringify(updatedVariant.data));

  const unsafeImage = await req('/api/admin/products', {
    method: 'POST',
    cookie: adminCookie,
    json: {
      name: 'Product with unsafe image URL',
      category: categoryId,
      images: [{ url: 'javascript:alert(1)' }],
    },
  });
  assert.equal(unsafeImage.status, 400);

  const served = await req(imgPath);
  assert.equal(served.status, 200);
  assert.match(served.headers.get('cache-control') || '', /immutable/);
  assert.equal(served.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await req('/uploads/does-not-exist.png')).status, 404);
});

test('product creation saves multiple priced variants and their attributes', async () => {
  const created = await req('/api/admin/products', {
    method: 'POST',
    cookie: adminCookie,
    json: {
      name: 'Multi-variant product',
      category: categoryId,
      variants: [
        {
          sku: 'MULTI-VAR-1',
          ageGroupLabel: '1-2 years',
          minAgeMonths: 12,
          maxAgeMonths: 24,
          price: 1200,
          stock: 5,
          attributes: [{ key: 'Color', value: 'Lavender' }, { key: 'Size', value: '2Y' }],
        },
        {
          sku: 'MULTI-VAR-2',
          ageGroupLabel: '2-3 years',
          minAgeMonths: 24,
          maxAgeMonths: 36,
          price: 1400,
          stock: 3,
          attributes: [{ key: 'Color', value: 'Rose' }, { key: 'Size', value: '3Y' }],
        },
      ],
    },
  });

  assert.equal(created.status, 201, JSON.stringify(created.data));
  let checkout;
  try {
    assert.equal(created.data.variants.length, 2);
    const detail = await req(`/api/admin/products/${created.data.product._id}`, { cookie: adminCookie });
    assert.equal(detail.status, 200);
    assert.deepEqual(detail.data.variants.map(item => item.attributes.map(({ key, value }) => ({ key, value }))), [
      [{ key: 'Color', value: 'Lavender' }, { key: 'Size', value: '2Y' }],
      [{ key: 'Color', value: 'Rose' }, { key: 'Size', value: '3Y' }],
    ]);
    const publicProduct = await req(`/api/catalog/products/${created.data.product.slug}`);
    assert.deepEqual(publicProduct.data.variants[0].attributes.map(({ key, value }) => ({ key, value })), [
      { key: 'Color', value: 'Lavender' },
      { key: 'Size', value: '2Y' },
    ]);
    const selectedVariant = created.data.variants[0];
    const added = await req('/api/cart/items', {
      method: 'POST',
      cookie: customerCookie,
      json: { productId: created.data.product._id, variantId: selectedVariant._id, quantity: 1 },
    });
    assert.deepEqual(added.data.cart.items[0].variant.attributes.map(({ key, value }) => ({ key, value })), [
      { key: 'Color', value: 'Lavender' },
      { key: 'Size', value: '2Y' },
    ]);
    checkout = await req('/api/orders/checkout', {
      method: 'POST',
      cookie: customerCookie,
      json: {
        shippingAddress: {
          fullName: 'Test Parent', phone: '9876543210', email: 'customer@test.local',
          line1: '12 Test Street', city: 'Mumbai', state: 'MH', pincode: '400001',
        },
      },
    });
    assert.equal(checkout.status, 201, JSON.stringify(checkout.data));
    assert.deepEqual(checkout.data.order.items[0].attributes.map(({ key, value }) => ({ key, value })), [
      { key: 'Color', value: 'Lavender' },
      { key: 'Size', value: '2Y' },
    ]);
  } finally {
    await req('/api/cart', { method: 'DELETE', cookie: customerCookie });
    // Settle the test order first so product deletion protection (F-23) permits cleanup.
    const orderId = checkout.data?.order?._id;
    if (orderId) {
      await req(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH', cookie: adminCookie, json: { status: 'cancelled' },
      });
    }
    await req(`/api/admin/products/${created.data.product._id}`, { method: 'DELETE', cookie: adminCookie });
  }
});

test('multi-image upload validates the entire batch and removes partial files on rejection', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
  const uploadsDir = path.resolve(process.cwd(), 'uploads');
  const existingFiles = new Set(fs.readdirSync(uploadsDir));
  const form = new FormData();
  form.append('files', new Blob([png], { type: 'image/png' }), 'valid-first.png');
  form.append('files', new Blob(['not an image'], { type: 'image/png' }), 'invalid-second.png');
  const response = await req('/api/admin/uploads/images', { method: 'POST', cookie: adminCookie, body: form });
  assert.equal(response.status, 400);
  const createdFiles = fs.readdirSync(uploadsDir).filter(file => !existingFiles.has(file));
  for (const file of createdFiles) uploadedFiles.push(path.join(uploadsDir, file));
  assert.deepEqual(createdFiles, []);

  const validForm = new FormData();
  validForm.append('files', new Blob([png], { type: 'image/png' }), 'first.png');
  validForm.append('files', new Blob([png], { type: 'image/png' }), 'second.png');
  const validResponse = await req('/api/admin/uploads/images', { method: 'POST', cookie: adminCookie, body: validForm });
  assert.equal(validResponse.status, 201);
  assert.equal(validResponse.data.files.length, 2);
  for (const file of validResponse.data.files) uploadedFiles.push(path.resolve(uploadsDir, file.filename));
});

test('cart, coupon, server-side pricing, checkout stock reservation and payment reconciliation', async () => {
  const add = await req('/api/cart/items', {
    method: 'POST', cookie: customerCookie,
    json: { productId, variantId, quantity: 2, price: 1, unitPrice: 1 }, // client price must be ignored
  });
  assert.equal(add.status, 200);
  assert.equal(add.data.cart.items[0].unitPrice, 1890);
  assert.equal(add.data.cart.subtotal, 3780);

  const coupon = await req('/api/cart/coupon', { method: 'POST', cookie: customerCookie, json: { code: 'TEST10' } });
  assert.equal(coupon.status, 200);
  assert.equal(coupon.data.cart.couponDiscount, 378);
  assert.equal(coupon.data.cart.grandTotal, 3402); // free shipping above ₹999

  const checkout = await req('/api/orders/checkout', {
    method: 'POST', cookie: customerCookie,
    json: {
      shippingAddress: {
        fullName: 'Test Parent', phone: '9876543210', email: 'customer@test.local',
        line1: '12 Test Street', city: 'Mumbai', state: 'MH', pincode: '400001',
      },
      grandTotal: 1, // tampered client total must be ignored
    },
  });
  assert.equal(checkout.status, 201, JSON.stringify(checkout.data));
  orderId = checkout.data.order._id;
  assert.equal(checkout.data.order.grandTotal, 3402);
  assert.equal(checkout.data.order.paymentStatus, 'pending');
  assert.match(checkout.data.order.paymentNote || '', /Awaiting payment confirmation/);
  assert.equal(checkout.data.payment.provider, 'cashfree');
  assert.equal(checkout.data.payment.amount, 340200);
  assert.ok(checkout.data.payment.orderId);
  assert.ok(!('keySecret' in checkout.data.payment));

  const variantAfter = await models.ProductVariant.findById(variantId);
  assert.equal(variantAfter.stock, 8);
  assert.ok(await models.InventoryMovement.findOne({ order: orderId, type: 'order_reserve' }));
  assert.equal((await req('/api/cart', { cookie: customerCookie })).data.cart.items.length, 0);

  const reconcile = await req(`/api/admin/orders/${orderId}/payment`, {
    method: 'PATCH', cookie: adminCookie, json: { status: 'paid', note: 'Manual bank transfer verified' },
  });
  assert.equal(reconcile.status, 200);
  assert.equal(reconcile.data.order.paymentStatus, 'paid');
  assert.equal(reconcile.data.order.fulfillmentStatus, 'confirmed');

  const myOrders = await req('/api/orders/my', { cookie: customerCookie });
  assert.equal(myOrders.status, 200);
  assert.ok(myOrders.data.orders.some(o => o._id === orderId));
});

test('eligible refunds and cancellations release reserved stock exactly once', async () => {
  const refunded = await req(`/api/admin/orders/${orderId}/payment`, {
    method: 'PATCH', cookie: adminCookie, json: { status: 'refunded', note: 'Refunded before fulfillment' },
  });
  assert.equal(refunded.status, 200, JSON.stringify(refunded.data));
  assert.equal(refunded.data.order.inventoryStatus, 'released');
  assert.equal((await models.ProductVariant.findById(variantId)).stock, 10);

  const duplicateRefund = await req(`/api/admin/orders/${orderId}/payment`, {
    method: 'PATCH', cookie: adminCookie, json: { status: 'refunded', note: 'Duplicate refund event' },
  });
  assert.equal(duplicateRefund.status, 200);
  assert.equal((await models.ProductVariant.findById(variantId)).stock, 10);

  await req('/api/cart/items', {
    method: 'POST', cookie: customerCookie,
    json: { productId, variantId, quantity: 1 },
  });
  const checkout = await req('/api/orders/checkout', {
    method: 'POST', cookie: customerCookie,
    json: {
      shippingAddress: {
        fullName: 'Test Parent', phone: '9876543210', email: 'customer@test.local',
        line1: '12 Test Street', city: 'Mumbai', state: 'MH', pincode: '400001',
      },
    },
  });
  assert.equal(checkout.status, 201, JSON.stringify(checkout.data));
  assert.equal((await models.ProductVariant.findById(variantId)).stock, 9);

  const cancelled = await req(`/api/admin/orders/${checkout.data.order._id}/status`, {
    method: 'PATCH', cookie: adminCookie, json: { status: 'cancelled', note: 'Customer cancellation' },
  });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.data));
  assert.equal(cancelled.data.order.inventoryStatus, 'released');
  assert.equal((await models.ProductVariant.findById(variantId)).stock, 10);

  const duplicateCancellation = await req(`/api/admin/orders/${checkout.data.order._id}/status`, {
    method: 'PATCH', cookie: adminCookie, json: { status: 'cancelled' },
  });
  assert.equal(duplicateCancellation.status, 400);
  assert.equal((await models.ProductVariant.findById(variantId)).stock, 10);

  await req('/api/cart/items', { method: 'POST', cookie: customerCookie, json: { productId, variantId, quantity: 1 } });
  const shippedCheckout = await req('/api/orders/checkout', {
    method: 'POST', cookie: customerCookie,
    json: {
      shippingAddress: {
        fullName: 'Test Parent', phone: '9876543210', email: 'customer@test.local',
        line1: '12 Test Street', city: 'Mumbai', state: 'MH', pincode: '400001',
      },
    },
  });
  assert.equal(shippedCheckout.status, 201);
  for (const status of ['confirmed', 'processing', 'packed', 'shipped']) {
    const updated = await req(`/api/admin/orders/${shippedCheckout.data.order._id}/status`, {
      method: 'PATCH', cookie: adminCookie, json: { status },
    });
    assert.equal(updated.status, 200, JSON.stringify(updated.data));
  }
  const shippedRefund = await req(`/api/admin/orders/${shippedCheckout.data.order._id}/payment`, {
    method: 'PATCH', cookie: adminCookie, json: { status: 'refunded', note: 'Refund after shipment' },
  });
  assert.equal(shippedRefund.status, 200);
  assert.equal(shippedRefund.data.order.inventoryStatus, 'committed');
  assert.equal((await models.ProductVariant.findById(variantId)).stock, 9);
  await models.ProductVariant.updateOne({ _id: variantId }, { $set: { stock: 10 } });
});

test('inventory list, dashboard counts, atomic stock operations, and reason history are available to admins', async () => {
  const inventory = await req('/api/admin/inventory', { cookie: adminCookie });
  assert.equal(inventory.status, 200, JSON.stringify(inventory.data));
  assert.equal(inventory.data.summary.totalStock, 10);
  assert.equal(inventory.data.summary.totalVariants, 2);
  assert.equal(inventory.data.items[0].sku, 'INT-ROM-12M');
  assert.equal((await req('/api/admin/inventory', { cookie: customerCookie })).status, 403);
  const dashboard = await req('/api/admin/dashboard', { cookie: adminCookie });
  assert.equal(dashboard.status, 200);
  assert.equal(dashboard.data.kpis.totalStock, 10);
  assert.equal(dashboard.data.kpis.lowStockCount, dashboard.data.kpis.lowStockVariants);

  const add = await req('/api/admin/inventory/adjust', {
    method: 'POST', cookie: adminCookie, json: { variantId, operation: 'add', quantity: 3, reason: 'Restock delivery' },
  });
  assert.equal(add.status, 200, JSON.stringify(add.data));
  assert.equal(add.data.variant.stock, 13);

  const deduct = await req('/api/admin/inventory/adjust', {
    method: 'POST', cookie: adminCookie, json: { variantId, operation: 'deduct', quantity: 2, reason: 'Damaged units' },
  });
  assert.equal(deduct.status, 200, JSON.stringify(deduct.data));
  assert.equal(deduct.data.variant.stock, 11);

  const set = await req('/api/admin/inventory/adjust', {
    method: 'POST', cookie: adminCookie, json: { variantId, operation: 'set', quantity: 10, reason: 'Cycle count correction' },
  });
  assert.equal(set.status, 200, JSON.stringify(set.data));

  const threshold = await req(`/api/admin/variants/${variantId}`, {
    method: 'PUT', cookie: adminCookie, json: { lowStockThreshold: 10 },
  });
  assert.equal(threshold.status, 200);
  const lowStock = await req('/api/admin/inventory?status=low', { cookie: adminCookie });
  assert.equal(lowStock.status, 200);
  assert.equal(lowStock.data.items.length, 1);

  const history = await req(`/api/admin/inventory/movements?variantId=${variantId}`, { cookie: adminCookie });
  assert.equal(history.status, 200);
  assert.ok(history.data.movements.some(m => m.reason === 'Restock delivery'));
  assert.ok(history.data.movements.some(m => m.reason === 'Damaged units'));
  assert.ok(history.data.movements.some(m => m.reason === 'Cycle count correction'));
  await models.ProductVariant.updateOne({ _id: variantId }, { $set: { lowStockThreshold: 5 } });
});

test('product CSV resolves normalized category names and slugs and reports row outcomes', async () => {
  const csv = [
    'productName,productSlug,categorySlug,variantSku,ageGroupLabel,minAgeMonths,maxAgeMonths,price,stock',
    'CSV Name Match,csv-name-match,"  BABY   CLOTHING  ",CSV-NAME-1,Newborn,0,3,500,4',
    'CSV Slug Match,csv-slug-match,baby-clothing,CSV-SLUG-2,Newborn,0,3,600,5',
    'Duplicate SKU,csv-duplicate,baby clothing,CSV-SLUG-2,Newborn,0,3,700,6',
    'Unknown Category,csv-unknown,not-a-category,CSV-UNKNOWN,Newborn,0,3,700,6',
    'Blank Price,csv-blank-price,baby-clothing,CSV-BLANK-PRICE,Newborn,0,3,,6',
  ].join('\n');
  const initialCategoryCount = await models.Category.countDocuments();

  const upload = async (dryRun) => {
    const form = new FormData();
    form.append('file', new Blob([csv], { type: 'text/csv' }), 'products.csv');
    return req(`/api/admin/csv/import?dryRun=${dryRun}`, { method: 'POST', cookie: adminCookie, body: form });
  };
  const preview = await upload(true);
  assert.equal(preview.status, 200, JSON.stringify(preview.data));
  assert.equal(preview.data.summary.readyRows, 2, JSON.stringify(preview.data));
  assert.equal(preview.data.summary.skippedRows, 1);
  assert.equal(preview.data.summary.failedRows, 2);
  assert.equal(preview.data.preview.length, 2);
  assert.ok(preview.data.errors.some(e => e.message.includes('Unknown category')));

  const imported = await upload(false);
  assert.equal(imported.status, 200, JSON.stringify(imported.data));
  assert.equal(imported.data.summary.importedRows, 2, JSON.stringify(imported.data));
  assert.equal(imported.data.summary.skippedRows, 1);
  assert.equal(imported.data.summary.failedRows, 2);
  assert.equal(await models.Category.countDocuments(), initialCategoryCount);
});

test('inventory CSV preview/import validates rows, records stock movements, and exports current stock', async () => {
  const csv = [
    'sku,stock,lowStockThreshold,reason',
    'INT-ROM-12M,11,4,Quarterly count',
    'UNKNOWN-SKU,2,1,Unknown SKU row',
    'UPLOADED-IMAGE-SKU,,3,Missing quantity',
  ].join('\n');
  const upload = async (dryRun) => {
    const form = new FormData();
    form.append('file', new Blob([csv], { type: 'text/csv' }), 'inventory.csv');
    return req(`/api/admin/inventory/import?dryRun=${dryRun}`, { method: 'POST', cookie: adminCookie, body: form });
  };

  const preview = await upload(true);
  assert.equal(preview.status, 200, JSON.stringify(preview.data));
  assert.equal(preview.data.summary.readyRows, 1);
  assert.equal(preview.data.summary.failedRows, 2);
  assert.equal((await models.ProductVariant.findById(variantId)).stock, 10);

  const imported = await upload(false);
  assert.equal(imported.status, 200, JSON.stringify(imported.data));
  assert.equal(imported.data.summary.importedRows, 1);
  assert.equal(imported.data.summary.failedRows, 2);
  assert.equal((await models.ProductVariant.findById(variantId)).stock, 11);

  const exportResponse = await req('/api/admin/inventory/export.csv', { cookie: adminCookie });
  assert.equal(exportResponse.status, 200);
  assert.match(exportResponse.headers.get('content-type') || '', /text\/csv/);
  assert.match(exportResponse.data.text, /"INT-ROM-12M","Integration Romper"/);
  assert.ok((await models.InventoryMovement.findOne({ variant: variantId, reason: 'Quarterly count' })));
  await models.ProductVariant.updateOne({ _id: variantId }, { $set: { stock: 10, lowStockThreshold: 5 } });
});

test('security headers, CORS allowlist and 404 sanitization', async () => {
  const res = await req('/api/does-not-exist', { headers: { Origin: 'http://localhost:3000' } });
  assert.equal(res.status, 404);
  assert.equal(res.headers.get('access-control-allow-origin'), 'http://localhost:3000');
  assert.equal(res.headers.get('access-control-allow-credentials'), 'true');
  assert.ok(res.headers.get('x-content-type-options'));
  assert.equal(res.data.success, false);
  assert.ok(!JSON.stringify(res.data).includes('at '));

  const blocked = await req('/api/health', { headers: { Origin: 'https://evil.example.com' } });
  assert.notEqual(blocked.headers.get('access-control-allow-origin'), 'https://evil.example.com');
});

const TEST_ADDRESS = {
  fullName: 'Test Parent', phone: '9876543210', email: 'customer@test.local',
  line1: '12 Test Street', city: 'Mumbai', state: 'MH', pincode: '400001',
};

test('server-side checkout is idempotent and payment signature verification confirms exactly once', async () => {
  const idempotencyKey = `idem-${randomBytes(6).toString('hex')}`;
  await req('/api/cart/items', {
    method: 'POST', cookie: customerCookie,
    json: { productId, variantId, quantity: 1 },
  });
  const first = await req('/api/orders/checkout', {
    method: 'POST', cookie: customerCookie,
    json: { shippingAddress: TEST_ADDRESS, idempotencyKey, grandTotal: 1 },
  });
  assert.equal(first.status, 201, JSON.stringify(first.data));
  const { order, payment: intent } = first.data;
  assert.equal(order.grandTotal, 1890);
  assert.equal(order.paymentStatus, 'pending');
  assert.equal(intent.provider, 'cashfree');
  assert.ok(intent.paymentSessionId);
  assert.equal(intent.amount, 189000);
  assert.equal(intent.currency, 'INR');
  assert.equal(intent.testMode, true);
  assert.ok(intent.orderId);
  assert.ok(!('keySecret' in intent));

  const repeat = await req('/api/orders/checkout', {
    method: 'POST', cookie: customerCookie,
    json: { shippingAddress: TEST_ADDRESS, idempotencyKey },
  });
  assert.equal(repeat.status, 200);
  assert.equal(repeat.data.idempotent, true);
  assert.equal(repeat.data.order._id, order._id);
  assert.equal(repeat.data.payment.orderId, intent.orderId);
  assert.equal(await models.Order.countDocuments({ idempotencyKey }), 1);

  const paymentId = `pay_sim_${randomBytes(6).toString('hex')}`;
  const signature = `sim_${intent.orderId}|${paymentId}`;
  const badSig = await req('/api/orders/verify-payment', {
    method: 'POST', cookie: customerCookie,
    json: { orderId: order._id, paymentId, signature: 'invalid-signature' },
  });
  assert.equal(badSig.status, 400);
  assert.equal((await models.Order.findById(order._id)).paymentStatus, 'pending');

  const verified = await req('/api/orders/verify-payment', {
    method: 'POST', cookie: customerCookie,
    json: { orderId: order._id, paymentId, signature },
  });
  assert.equal(verified.status, 200, JSON.stringify(verified.data));
  assert.equal(verified.data.order.paymentStatus, 'paid');
  assert.equal(verified.data.order.fulfillmentStatus, 'confirmed');
  const paymentDoc = await models.Payment.findById(verified.data.payment._id);
  assert.equal(paymentDoc.providerPaymentId, paymentId);
  assert.ok(paymentDoc.verifiedAt);

  const repeatVerify = await req('/api/orders/verify-payment', {
    method: 'POST', cookie: customerCookie,
    json: { orderId: order._id, paymentId, signature },
  });
  assert.equal(repeatVerify.status, 200);
  assert.equal(repeatVerify.data.alreadyApplied, true);
  assert.equal((await models.Order.findById(order._id)).statusHistory.length, 2);
});

test('failed payment releases stock, retry re-reserves it, and webhook HMAC is enforced', async () => {
  const { computeWebhookSignature } = await import('../src/services/cashfreeService.js');
  // Normalize stock after earlier checkout tests so this test starts from a known state.
  await models.ProductVariant.updateOne({ _id: variantId }, { $set: { stock: 10 } });
  await req('/api/cart/items', {
    method: 'POST', cookie: customerCookie,
    json: { productId, variantId, quantity: 1 },
  });
  const checkout = await req('/api/orders/checkout', {
    method: 'POST', cookie: customerCookie,
    json: { shippingAddress: TEST_ADDRESS },
  });
  assert.equal(checkout.status, 201, JSON.stringify(checkout.data));
  const order = checkout.data.order;
  const stockBefore = (await models.ProductVariant.findById(variantId)).stock;
  assert.equal(stockBefore, 9);

  const failed = await req('/api/orders/fail-payment', {
    method: 'POST', cookie: customerCookie, json: { orderId: order._id },
  });
  assert.equal(failed.status, 200);
  assert.equal(failed.data.order.paymentStatus, 'failed');
  assert.equal(failed.data.order.fulfillmentStatus, 'cancelled');
  assert.equal(failed.data.order.inventoryStatus, 'released');
  assert.equal((await models.ProductVariant.findById(variantId)).stock, 10);

  const retry = await req('/api/orders/retry-payment', {
    method: 'POST', cookie: customerCookie, json: { orderId: order._id },
  });
  assert.equal(retry.status, 200, JSON.stringify(retry.data));
  assert.equal(retry.data.order.paymentStatus, 'pending');
  assert.notEqual(retry.data.payment.orderId, checkout.data.payment.orderId);
  assert.equal((await models.ProductVariant.findById(variantId)).stock, 9);

  const cfPaymentId = `pay_webhook_${randomBytes(6).toString('hex')}`;
  const raw = JSON.stringify({
    type: 'PAYMENT_SUCCESS_WEBHOOK',
    data: {
      order: {
        order_id: retry.data.payment.orderId,
        order_amount: retry.data.payment.amount / 100,
        order_currency: 'INR',
      },
      payment: {
        cf_payment_id: cfPaymentId,
        payment_status: 'SUCCESS',
        payment_amount: retry.data.payment.amount / 100,
        payment_currency: 'INR',
      },
    },
  });
  const timestamp = String(Date.now());
  const badSignature = await req('/api/webhooks/cashfree', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-webhook-signature': 'invalid', 'x-webhook-timestamp': timestamp }, body: raw,
  });
  assert.equal(badSignature.status, 401);
  assert.equal((await models.Order.findById(order._id)).paymentStatus, 'pending');

  const signature = computeWebhookSignature(raw, timestamp);
  const webhook = await req('/api/webhooks/cashfree', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-webhook-signature': signature, 'x-webhook-timestamp': timestamp }, body: raw,
  });
  assert.equal(webhook.status, 200, JSON.stringify(webhook.data));
  assert.equal(webhook.data.received, true);
  const confirmed = await models.Order.findById(order._id);
  assert.equal(confirmed.paymentStatus, 'paid');
  assert.equal(confirmed.fulfillmentStatus, 'confirmed');
  const webhookPayment = await models.Payment.findOne({ providerOrderId: retry.data.payment.orderId });
  assert.equal(webhookPayment.providerPaymentId, cfPaymentId);
  await models.ProductVariant.updateOne({ _id: variantId }, { $set: { stock: 10 } });
});

test('admin media removal deletes unshared uploads, preserves shared images, and retries missing or failed deletes', async () => {
  const suffix = randomBytes(6).toString('hex');
  const filenames = {
    shared: `shared-${suffix}.png`,
    failure: `failure-${suffix}.png`,
    bulkOne: `bulk-one-${suffix}.png`,
    bulkTwo: `bulk-two-${suffix}.png`,
    replacement: `replacement-${suffix}.png`,
    cmsReplacement: `cms-replacement-${suffix}.png`,
    category: `category-${suffix}.png`,
  };
  const paths = Object.fromEntries(Object.entries(filenames).map(([key, filename]) => [key, path.join(TEST_MEDIA_DIR, filename)]));
  const urls = Object.fromEntries(Object.entries(filenames).map(([key, filename]) => [key, `/uploads/${filename}`]));
  const slug = `media-cleanup-${suffix}`;
  let category, product, bulkProduct, variant, carousel;
  fs.mkdirSync(TEST_MEDIA_DIR, { recursive: true });
  try {
    fs.writeFileSync(paths.shared, 'shared-media');
    fs.mkdirSync(paths.failure);
    fs.writeFileSync(paths.bulkOne, 'bulk-one');
    fs.writeFileSync(paths.bulkTwo, 'bulk-two');
    fs.writeFileSync(paths.replacement, 'product-replacement');
    fs.writeFileSync(paths.cmsReplacement, 'cms-replacement');
    fs.writeFileSync(paths.category, 'category-image');

    category = await models.Category.create({ name: `Media ${suffix}`, slug, image: urls.category });
    product = await models.Product.create({
      name: `Media product ${suffix}`,
      slug: `${slug}-product`,
      category: category._id,
      images: [{ url: urls.shared }, { url: '/uploads/missing-media-file.png' }],
    });
    variant = await models.ProductVariant.create({
      product: product._id,
      sku: `MEDIA-${suffix}`,
      ageGroupLabel: '1-2 years',
      minAgeMonths: 12,
      maxAgeMonths: 24,
      price: 100,
      stock: 1,
      images: [{ url: urls.shared }],
    });
    carousel = await models.CarouselItem.create({
      title: 'Shared media test',
      imageUrl: urls.shared,
      isActive: true,
    });

    let home = await req('/api/admin/home-content', { cookie: adminCookie });
    const sharedHomeContent = JSON.parse(JSON.stringify(home.data.content));
    sharedHomeContent.hero.image = urls.shared;
    let response = await req('/api/admin/home-content', {
      method: 'PUT',
      cookie: adminCookie,
      json: { content: sharedHomeContent, revision: home.data.revision },
    });
    assert.equal(response.status, 200, JSON.stringify(response.data));

    response = await req(`/api/admin/products/${product._id}`, {
      method: 'PUT',
      cookie: adminCookie,
      json: { images: [{ url: urls.replacement }, { url: '/uploads/missing-media-file.png' }] },
    });
    assert.equal(response.status, 200, JSON.stringify(response.data));
    assert.equal(fs.existsSync(paths.shared), true, 'the variant, CMS carousel, and homepage still reference the shared file');

    response = await req(`/api/admin/variants/${variant._id}`, {
      method: 'DELETE',
      cookie: adminCookie,
    });
    assert.equal(response.status, 200, JSON.stringify(response.data));
    assert.equal(fs.existsSync(paths.shared), true, 'the CMS carousel and homepage still reference the shared file');

    response = await req(`/api/admin/cms/carousel/${carousel._id}`, {
      method: 'PUT',
      cookie: adminCookie,
      json: { imageUrl: urls.cmsReplacement },
    });
    assert.equal(response.status, 200, JSON.stringify(response.data));
    assert.equal(fs.existsSync(paths.shared), true, 'the homepage still references the replaced CMS image');

    response = await req(`/api/admin/cms/carousel/${carousel._id}`, {
      method: 'DELETE',
      cookie: adminCookie,
    });
    assert.equal(response.status, 200, JSON.stringify(response.data));
    assert.equal(fs.existsSync(paths.cmsReplacement), false, 'deleting a CMS record removes its now-unused image');
    assert.equal(fs.existsSync(paths.shared), true, 'the homepage continues to reference the shared upload');

    home = await req('/api/admin/home-content', { cookie: adminCookie });
    const restoredHomeContent = JSON.parse(JSON.stringify(home.data.content));
    restoredHomeContent.hero.image = DEFAULT_HOME_CONTENT.hero.image;
    response = await req('/api/admin/home-content', {
      method: 'PUT',
      cookie: adminCookie,
      json: { content: restoredHomeContent, revision: home.data.revision },
    });
    assert.equal(response.status, 200, JSON.stringify(response.data));
    assert.equal(fs.existsSync(paths.shared), false, 'removing the final homepage reference deletes the upload');

    response = await req(`/api/admin/categories/${category._id}`, {
      method: 'PUT',
      cookie: adminCookie,
      json: { image: '' },
    });
    assert.equal(response.status, 200, JSON.stringify(response.data));
    assert.equal(fs.existsSync(paths.category), false, 'category image replacement deletes its unused upload');

    response = await req(`/api/admin/products/${product._id}`, {
      method: 'PUT',
      cookie: adminCookie,
      json: { images: [{ url: urls.failure }] },
    });
    assert.equal(response.status, 200, JSON.stringify(response.data));
    response = await req(`/api/admin/products/${product._id}`, {
      method: 'PUT',
      cookie: adminCookie,
      json: { images: [] },
    });
    assert.equal(response.status, 502);
    assert.match(response.data.message, /media storage/);
    assert.deepEqual((await models.Product.findById(product._id)).images.map(image => image.url), [urls.failure]);

    fs.rmSync(paths.failure, { recursive: true, force: true });
    response = await req(`/api/admin/products/${product._id}`, {
      method: 'PUT',
      cookie: adminCookie,
      json: { images: [] },
    });
    assert.equal(response.status, 200, JSON.stringify(response.data));
    assert.equal((await models.Product.findById(product._id)).images.length, 0);

    response = await req(`/api/admin/products/${product._id}`, {
      method: 'PUT',
      cookie: adminCookie,
      json: { images: [] },
    });
    assert.equal(response.status, 200, JSON.stringify(response.data), 'repeated removal is idempotent');

    bulkProduct = await models.Product.create({
      name: `Bulk media product ${suffix}`,
      slug: `${slug}-bulk`,
      category: category._id,
      images: [{ url: urls.bulkOne }, { url: urls.bulkTwo }],
    });
    response = await req(`/api/admin/products/${bulkProduct._id}`, {
      method: 'DELETE',
      cookie: adminCookie,
    });
    assert.equal(response.status, 200, JSON.stringify(response.data));
    assert.equal(fs.existsSync(paths.bulkOne), false);
    assert.equal(fs.existsSync(paths.bulkTwo), false);
  } finally {
    if (adminCookie) await req('/api/admin/home-content/reset', { method: 'POST', cookie: adminCookie });
    if (product) await models.Product.deleteOne({ _id: product._id });
    if (bulkProduct) {
      await models.Product.deleteOne({ _id: bulkProduct._id });
      await models.ProductVariant.deleteMany({ product: bulkProduct._id });
    }
    if (product) await models.ProductVariant.deleteMany({ product: product._id });
    if (carousel) await models.CarouselItem.deleteOne({ _id: carousel._id });
    if (category) await models.Category.deleteOne({ _id: category._id });
    for (const filePath of Object.values(paths)) fs.rmSync(filePath, { recursive: true, force: true });
  }
});

test('live R2 admin image removal preserves shared objects and deletes the final reference', {
  skip: !RUN_LIVE_R2_MEDIA_TEST,
}, async () => {
  const { DeleteObjectCommand, HeadObjectCommand } = await import('@aws-sdk/client-s3');
  const { createR2StorageFromEnv, uploadMediaFile } = await import('../src/services/mediaStorage.js');
  const { storage, missing } = createR2StorageFromEnv();
  assert.deepEqual(missing, [], 'live R2 credentials and bucket configuration are required');

  const suffix = randomBytes(12).toString('hex');
  const filename = `admin-removal-check-${suffix}.png`;
  const filePath = path.join(TEST_MEDIA_DIR, filename);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jXioAAAAASUVORK5CYII=', 'base64');
  const slug = `live-r2-media-${suffix}`;
  let url = '';
  let firstProduct, secondProduct;
  let deleted = false;
  const login = await req('/api/auth/login', {
    method: 'POST',
    json: { identifier: 'admin@test.local', password: 'AdminPass123!' },
  });
  assert.equal(login.status, 200);
  const liveAdminCookie = cookieHeader(login.setCookies);
  fs.mkdirSync(TEST_MEDIA_DIR, { recursive: true });

  const exists = async () => {
    try {
      await storage.client.send(new HeadObjectCommand({ Bucket: storage.bucket, Key: `uploads/${filename}` }));
      return true;
    } catch (error) {
      if (error?.$metadata?.httpStatusCode === 404 || error?.name === 'NotFound' || error?.name === 'NoSuchKey') return false;
      throw error;
    }
  };

  try {
    fs.writeFileSync(filePath, png);
    url = await uploadMediaFile({ path: filePath, filename, mimetype: 'image/png', size: png.length }, storage);
    assert.equal(await exists(), true, 'the temporary test object was uploaded to R2');

    firstProduct = await models.Product.create({
      name: `Live R2 image one ${suffix}`,
      slug: `${slug}-one`,
      category: categoryId,
      images: [{ url }],
    });
    secondProduct = await models.Product.create({
      name: `Live R2 image two ${suffix}`,
      slug: `${slug}-two`,
      category: categoryId,
      images: [{ url }],
    });

    let response = await req(`/api/admin/products/${firstProduct._id}`, {
      method: 'PUT',
      cookie: liveAdminCookie,
      json: { images: [] },
    });
    assert.equal(response.status, 200, JSON.stringify(response.data));
    assert.equal((await models.Product.findById(firstProduct._id)).images.length, 0);
    assert.equal(await exists(), true, 'the other product still references the shared R2 object');

    response = await req(`/api/admin/products/${secondProduct._id}`, {
      method: 'PUT',
      cookie: liveAdminCookie,
      json: { images: [] },
    });
    assert.equal(response.status, 200, JSON.stringify(response.data));
    assert.equal((await models.Product.findById(secondProduct._id)).images.length, 0);
    assert.equal(await exists(), false, 'the R2 object is absent after its last reference is removed');
    deleted = true;
  } finally {
    if (firstProduct) await models.Product.deleteOne({ _id: firstProduct._id });
    if (secondProduct) await models.Product.deleteOne({ _id: secondProduct._id });
    if (url && !deleted) {
      await storage.client.send(new DeleteObjectCommand({ Bucket: storage.bucket, Key: `uploads/${filename}` })).catch(() => {});
    }
    fs.rmSync(filePath, { force: true });
  }
});
