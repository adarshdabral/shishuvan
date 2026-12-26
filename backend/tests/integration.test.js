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
const TEST_DB_URI = process.env.TEST_MONGODB_URI;
if (TEST_DB_URI && !['127.0.0.1', 'localhost'].includes(new URL(TEST_DB_URI).hostname)) {
  throw new Error('TEST_MONGODB_URI must point to a local, isolated test MongoDB service');
}
const DB_URI = TEST_DB_URI || `mongodb://127.0.0.1:${DB_PORT}/shishuvan_test`;
const managesMongo = !TEST_DB_URI;
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = DB_URI;
process.env.CLIENT_URL = 'http://localhost:3000';
process.env.JWT_ACCESS_SECRET = randomBytes(32).toString('hex');
process.env.JWT_REFRESH_SECRET = randomBytes(32).toString('hex');
process.env.COOKIE_SECURE = 'false';
process.env.CASHFREE_ENABLED = 'false';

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

test('homepage CMS read/update/validation/optimistic concurrency/reset', async () => {
  const initial = await req('/api/admin/home-content', { cookie: adminCookie });
  assert.equal(initial.status, 200);
  assert.equal(initial.data.revision, 1);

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
  assert.match(checkout.data.order.paymentNote || '', /KYC/);

  const variantAfter = await models.ProductVariant.findById(variantId);
  assert.equal(variantAfter.stock, 8);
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
