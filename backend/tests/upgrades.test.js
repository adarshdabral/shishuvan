import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';

const DB_PORT = 27098;
const DB_URI = process.env.TEST_MONGODB_URI || `mongodb://127.0.0.1:${DB_PORT}/shishuvan_upgrades_test`;
const managesMongo = !process.env.TEST_MONGODB_URI;
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = DB_URI;
process.env.CLIENT_URL = 'http://localhost:3000';
process.env.JWT_ACCESS_SECRET = randomBytes(32).toString('hex');
process.env.JWT_REFRESH_SECRET = randomBytes(32).toString('hex');
process.env.COOKIE_SECURE = 'false';
delete process.env.CASHFREE_ENABLED;

const sleep = ms => new Promise(r => setTimeout(r, ms));
const EXPECTED_AGE_GROUPS = ['0–3M', '3–6M', '6–9M', '6–12M', '9–12M', '12–18M', '18–24M', '1–2Y', '2–3Y', '3–5Y'];

let mongod, server, base, dbpath, models;
let adminCookie = '', customerCookie = '';
let catA, catB, catC, customerId;

async function req(urlPath, { method = 'GET', json, cookie } = {}) {
  const res = await fetch(`${base}${urlPath}`, {
    method,
    headers: {
      ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: json !== undefined ? JSON.stringify(json) : undefined,
  });
  const setCookies = res.headers.getSetCookie?.() || [];
  const text = await res.text();
  let data = {};
  try { data = JSON.parse(text); } catch { data = { text }; }
  return { status: res.status, data, setCookies };
}

function cookieHeader(setCookies) {
  return setCookies.map(c => c.split(';')[0]).join('; ');
}

before(async () => {
  if (managesMongo) {
    dbpath = fs.mkdtempSync(path.join(os.tmpdir(), 'shishuvan-upgrades-'));
    mongod = spawn('mongod', ['--dbpath', dbpath, '--port', String(DB_PORT), '--bind_ip', '127.0.0.1', '--quiet'], { stdio: 'ignore' });
  }
  let connected = false;
  for (let i = 0; i < 60; i++) {
    try { await mongoose.connect(DB_URI, { serverSelectionTimeoutMS: 500 }); connected = true; break; }
    catch { await sleep(250); }
  }
  if (!connected) throw new Error('MongoDB test service did not start');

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
    Order: (await import('../src/models/Order.js')).Order,
    HomeContent: (await import('../src/models/Content.js')).HomeContent,
  };
  const { User, Category, HomeContent } = models;
  const { DEFAULT_HOME_CONTENT } = await import('../src/config/defaultHomeContent.js');
  const admin = await User.create({ name: 'Upgrade Admin', username: 'upgadmin', email: 'upgadmin@test.local', password: 'AdminPass123!', role: 'admin', isActive: true });
  const customer = await User.create({ name: 'Upgrade Customer', username: 'upgcust', email: 'upgcust@test.local', password: 'CustomerPass123!', role: 'customer', isActive: true });
  customerId = customer._id.toString();
  await HomeContent.create({ key: 'home', content: DEFAULT_HOME_CONTENT, revision: 1 });
  catA = (await Category.create({ name: 'Alphabet First', slug: 'alphabet-first', isActive: true }))._id.toString();
  catB = (await Category.create({ name: 'Beta Second', slug: 'beta-second', isActive: true }))._id.toString();
  catC = (await Category.create({ name: 'Gamma Third', slug: 'gamma-third', isActive: true }))._id.toString();
  assert.ok(admin && customer);
});

after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await mongoose.disconnect();
  if (mongod && mongod.exitCode === null) {
    mongod.kill('SIGTERM');
    await sleep(300);
    if (mongod.exitCode === null) mongod.kill('SIGKILL');
  }
  if (dbpath) fs.rmSync(dbpath, { recursive: true, force: true });
});

async function login(email, password) {
  const r = await req('/api/auth/login', { method: 'POST', json: { identifier: email, password } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return cookieHeader(r.setCookies);
}

function productPayload(overrides = {}) {
  return {
    name: 'Test Romper',
    category: catA,
    shortDescription: 'Soft romper',
    description: 'A very soft romper',
    specifications: [{ key: 'Fabric', value: 'Cotton' }, { key: 'Care', value: 'Gentle wash' }],
    ageGroups: ['0–3M', '3–6M'],
    variants: [{
      sku: 'TEST-ROM-03',
      ageGroupLabel: '0-3 months',
      minAgeMonths: 0,
      maxAgeMonths: 3,
      price: 499,
      stock: 8,
      attributes: [{ key: 'Color', value: 'Lavender' }],
    }],
    ...overrides,
  };
}

test('auth works and predefined global age groups are exposed consistently', async () => {
  adminCookie = await login('upgadmin@test.local', 'AdminPass123!');
  customerCookie = await login('upgcust@test.local', 'CustomerPass123!');
  const adminMeta = await req('/api/admin/age-groups', { cookie: adminCookie });
  assert.equal(adminMeta.status, 200);
  assert.deepEqual(adminMeta.data.ageGroups.map((a) => a.label), EXPECTED_AGE_GROUPS);
  const publicMeta = await req('/api/catalog/filters/meta');
  assert.deepEqual(publicMeta.data.ageGroups.map((a) => a.label), EXPECTED_AGE_GROUPS);
  assert.deepEqual(publicMeta.data.predefinedAgeGroups, EXPECTED_AGE_GROUPS);
  assert.equal(adminMeta.data.allAgesLabel, 'All Ages');
  assert.deepEqual(publicMeta.data.selectableAgeGroups, [...EXPECTED_AGE_GROUPS, 'All Ages']);
  assert.equal(publicMeta.data.allAgesLabel, 'All Ages');
});

test('category merchandising: append new categories, reorder persistently and hide/show', async () => {
  const before = await req('/api/admin/categories', { cookie: adminCookie });
  assert.deepEqual(before.data.categories.map((c) => c.name), ['Alphabet First', 'Beta Second', 'Gamma Third']);
  const created = await req('/api/admin/categories', { method: 'POST', cookie: adminCookie, json: { name: 'Delta Fourth', isActive: true } });
  assert.equal(created.status, 201);
  assert.equal(created.data.category.sortOrder, 3);
  const after = await req('/api/admin/categories', { cookie: adminCookie });
  assert.deepEqual(after.data.categories.map((c) => c.name), ['Alphabet First', 'Beta Second', 'Gamma Third', 'Delta Fourth']);

  const ids = after.data.categories.map((c) => c._id);
  const reordered = await req('/api/admin/categories/reorder', { method: 'POST', cookie: adminCookie, json: { ids: [ids[2], ids[0], ids[3], ids[1]] } });
  assert.equal(reordered.status, 200, JSON.stringify(reordered.data));
  assert.deepEqual(reordered.data.categories.map((c) => c._id), [ids[2], ids[0], ids[3], ids[1]]);
  const publicCats = await req('/api/catalog/categories');
  assert.deepEqual(publicCats.data.categories.map((c) => c._id), [ids[2], ids[0], ids[3], ids[1]]);
  const metaCats = await req('/api/catalog/filters/meta');
  assert.deepEqual(metaCats.data.categories.map((c) => c._id), [ids[2], ids[0], ids[3], ids[1]]);

  const hide = await req(`/api/admin/categories/${ids[2]}`, { method: 'PUT', cookie: adminCookie, json: { isActive: false } });
  assert.equal(hide.status, 200);
  const hiddenPublic = await req('/api/catalog/categories');
  assert.ok(!hiddenPublic.data.categories.some((c) => c._id === ids[2]));
  await req(`/api/admin/categories/${ids[2]}`, { method: 'PUT', cookie: adminCookie, json: { isActive: true } });
});

test('custom age groups validate, filter, and coexist with predefined labels', async () => {
  for (const invalidGroups of [
    [''],
    ['Preemie', ' preemie '],
    ['x'.repeat(41)],
  ]) {
    const invalid = await req('/api/admin/products', {
      method: 'POST',
      cookie: adminCookie,
      json: productPayload({ ageGroups: invalidGroups }),
    });
    assert.equal(invalid.status, 400);
  }

  const created = await req('/api/admin/products', {
    method: 'POST', cookie: adminCookie,
    json: productPayload({
      name: 'Muslin Wonder Wrap',
      ageGroups: ['0–3M', '6–9M', '2–3Y'],
      variants: [
        { sku: 'MWW-03', ageGroupLabel: '0-3 months', minAgeMonths: 0, maxAgeMonths: 3, price: 499, stock: 8, attributes: [{ key: 'Color', value: 'Lavender' }] },
        { sku: 'MWW-69', ageGroupLabel: '6-9 months', minAgeMonths: 6, maxAgeMonths: 9, price: 599, stock: 4, attributes: [{ key: 'Color', value: 'Sage' }] },
      ],
    }),
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  assert.deepEqual(created.data.product.ageGroups, ['0–3M', '6–9M', '2–3Y']);
  const productId = created.data.product._id;

  const customProduct = await req('/api/admin/products', {
    method: 'POST',
    cookie: adminCookie,
    json: productPayload({
      name: 'Custom Age Labels Product',
      ageGroups: ['Preemie', 'Toddler 2+'],
      variants: [{
        sku: 'CUSTOM-AGE-01',
        ageGroupLabel: 'Preemie',
        minAgeMonths: 0,
        maxAgeMonths: 3,
        price: 499,
        stock: 5,
      }],
    }),
  });
  assert.equal(customProduct.status, 201, JSON.stringify(customProduct.data));
  assert.deepEqual(customProduct.data.product.ageGroups, ['Preemie', 'Toddler 2+']);
  const customProductId = customProduct.data.product._id;
  const customAdminMeta = await req('/api/admin/age-groups', { cookie: adminCookie });
  assert.ok(customAdminMeta.data.selectableAgeGroups.includes('Preemie'));
  const customPublicMeta = await req('/api/catalog/filters/meta');
  assert.ok(customPublicMeta.data.selectableAgeGroups.includes('Toddler 2+'));
  const customFilter = await req('/api/catalog/products?ageGroup=preemie');
  assert.ok(customFilter.data.products.some((product) => product._id === customProductId));
  const customAdminFilter = await req('/api/admin/products?ageGroup=Preemie', { cookie: adminCookie });
  assert.ok(customAdminFilter.data.products.some((product) => product._id === customProductId));
  const customDetail = await req('/api/catalog/products/custom-age-labels-product?ageGroup=Preemie');
  assert.equal(customDetail.status, 200);
  assert.equal(customDetail.data.variants.length, 1);
  const updatedCustom = await req(`/api/admin/products/${customProductId}`, {
    method: 'PUT',
    cookie: adminCookie,
    json: { ageGroups: ['Toddler 2+', 'Special care'] },
  });
  assert.deepEqual(updatedCustom.data.product.ageGroups, ['Toddler 2+', 'Special care']);

  const detail = await req('/api/catalog/products/muslin-wonder-wrap');
  assert.equal(detail.status, 200);
  assert.deepEqual(detail.data.product.specifications.map(({ key, value }) => ({ key, value })), [{ key: 'Fabric', value: 'Cotton' }, { key: 'Care', value: 'Gentle wash' }]);

  // Search by product name returns one parent product, not duplicate variant cards.
  const byName = await req('/api/catalog/products?q=Muslin');
  assert.equal(byName.data.products.filter((p) => p._id === productId).length, 1);
  // Search by variant attribute (color) returns the parent product once.
  const byAttr = await req('/api/catalog/products?q=Sage');
  assert.equal(byAttr.data.total, 1);
  assert.equal(byAttr.data.products[0]._id, productId);

  // Multi-select age groups with pagination.
  const multiAge = await req('/api/catalog/products?ageGroup=0%E2%80%933M,2%E2%80%933Y&limit=1&page=1');
  assert.equal(multiAge.data.total, 1);
  assert.equal(multiAge.data.products[0]._id, productId);
  const noAge = await req('/api/catalog/products?ageGroup=18%E2%80%9324M');
  assert.ok(!noAge.data.products.some((p) => p._id === productId));

  const updated = await req(`/api/admin/products/${productId}`, {
    method: 'PUT', cookie: adminCookie,
    json: { specifications: [{ key: 'Material', value: 'GOTS muslin' }], ageGroups: ['3–6M'] },
  });
  assert.equal(updated.status, 200);
  assert.deepEqual(updated.data.product.specifications.map(({ key, value }) => ({ key, value })), [{ key: 'Material', value: 'GOTS muslin' }]);
  const detail2 = await req('/api/catalog/products/muslin-wonder-wrap');
  assert.deepEqual(detail2.data.product.specifications.map(({ key, value }) => ({ key, value })), [{ key: 'Material', value: 'GOTS muslin' }]);
  assert.deepEqual(detail2.data.product.ageGroups, ['3–6M']);

  // "All Ages" is universal: it normalizes away specific stages and matches every filter.
  const universal = await req(`/api/admin/products/${productId}`, {
    method: 'PUT', cookie: adminCookie,
    json: { ageGroups: ['0–3M', 'All Ages'] },
  });
  assert.equal(universal.status, 200);
  assert.deepEqual(universal.data.product.ageGroups, ['All Ages']);
  for (const age of ['0–3M', '18–24M', '3–5Y', 'All Ages']) {
    const filtered = await req(`/api/catalog/products?ageGroup=${encodeURIComponent(age)}`);
    assert.ok(filtered.data.products.some((p) => p._id === productId), `All Ages product missing for ${age}`);
  }
  const adminFiltered = await req(`/api/admin/products?ageGroup=${encodeURIComponent('18–24M')}`, { cookie: adminCookie });
  assert.ok(adminFiltered.data.products.some((p) => p._id === productId));
  const bulkUniversal = await req('/api/admin/products/bulk', {
    method: 'POST', cookie: adminCookie,
    json: { ids: [productId], action: 'set_age_groups', ageGroups: ['3–5Y', 'All Ages'] },
  });
  assert.equal(bulkUniversal.status, 200);
  const afterBulk = await req(`/api/admin/products/${productId}`, { cookie: adminCookie });
  assert.deepEqual(afterBulk.data.product.ageGroups, ['All Ages']);

  // Older products with no ageGroups array still render and remain discoverable.
  await models.Product.collection.updateOne({ _id: new mongoose.Types.ObjectId(productId) }, { $unset: { ageGroups: '' } });
  const legacyDetail = await req('/api/catalog/products/muslin-wonder-wrap');
  assert.equal(legacyDetail.status, 200);
  assert.deepEqual(legacyDetail.data.product.ageGroups, []);
  const legacyCatalog = await req('/api/catalog/products?ageGroup=0%E2%80%933M');
  assert.equal(legacyCatalog.status, 200);
});

test('product lifecycle: active toggle, archive/restore, permanent deletion and order protection', async () => {
  const created = await req('/api/admin/products', { method: 'POST', cookie: adminCookie, json: productPayload({ name: 'Lifecycle Onesie' }) });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const id = created.data.product._id;
  const slug = created.data.product.slug;
  const variantId = created.data.variants[0]._id;

  const inactive = await req(`/api/admin/products/${id}`, { method: 'PUT', cookie: adminCookie, json: { isActive: false } });
  assert.equal(inactive.data.product.isActive, false);
  assert.equal((await req(`/api/catalog/products/${slug}`)).status, 404);
  assert.ok(!(await req('/api/catalog/products?q=Lifecycle')).data.products.some((p) => p._id === id));

  const active = await req(`/api/admin/products/${id}`, { method: 'PUT', cookie: adminCookie, json: { isActive: true } });
  assert.equal(active.data.product.isActive, true);
  assert.equal((await req(`/api/catalog/products/${slug}`)).status, 200);

  // Guest + authenticated cart quantity and stock checks.
  const added = await req('/api/cart/items', { method: 'POST', cookie: customerCookie, json: { productId: id, variantId, quantity: 2 } });
  assert.equal(added.status, 200);
  assert.equal(added.data.cart.items[0].quantity, 2);
  const tooMany = await req(`/api/cart/items/${added.data.cart.items[0]._id}`, { method: 'PATCH', cookie: customerCookie, json: { quantity: 99 } });
  assert.equal(tooMany.status, 400);
  const cartBefore = await req('/api/cart', { cookie: customerCookie });
  assert.equal(cartBefore.data.cart.items.length, 1);

  // Order creates a historical snapshot for reviews + deletion protection checks.
  const checkout = await req('/api/orders/checkout', {
    method: 'POST', cookie: customerCookie,
    json: { shippingAddress: { fullName: 'Upgrade Parent', phone: '9876543210', email: 'upgcust@test.local', line1: '12 Test Street', city: 'Mumbai', state: 'MH', pincode: '400001' } },
  });
  assert.equal(checkout.status, 201, JSON.stringify(checkout.data));
  const orderId = checkout.data.order._id;

  const archived = await req(`/api/admin/products/${id}/archive`, { method: 'POST', cookie: adminCookie });
  assert.equal(archived.data.product.isArchived, true);
  assert.equal((await req(`/api/catalog/products/${slug}`)).status, 404);
  assert.ok(!(await req('/api/catalog/products?q=Lifecycle')).data.products.some((p) => p._id === id));
  assert.equal((await req('/api/admin/products?status=archived', { cookie: adminCookie })).data.products.some((p) => p._id === id), true);
  // Archived product cannot be added to cart.
  const blockedCart = await req('/api/cart/items', { method: 'POST', cookie: customerCookie, json: { productId: id, variantId, quantity: 1 } });
  assert.equal(blockedCart.status, 404);

  const restored = await req(`/api/admin/products/${id}/restore`, { method: 'POST', cookie: adminCookie });
  assert.equal(restored.data.product.isArchived, false);
  assert.equal((await req(`/api/catalog/products/${slug}`)).status, 200);

  // F-23: permanent deletion is blocked while an active order references the product.
  const blockedBulkDelete = await req('/api/admin/products/bulk', {
    method: 'POST', cookie: adminCookie, json: { ids: [id], action: 'delete' },
  });
  assert.equal(blockedBulkDelete.status, 400);
  assert.ok(await models.Product.findById(id), 'bulk deletion must not partially delete an order-protected batch');
  const blockedDelete = await req(`/api/admin/products/${id}`, { method: 'DELETE', cookie: adminCookie });
  assert.equal(blockedDelete.status, 400);
  const cancelledOrder = await req(`/api/admin/orders/${orderId}/status`, {
    method: 'PATCH', cookie: adminCookie, json: { status: 'cancelled', note: 'Test cleanup' },
  });
  assert.equal(cancelledOrder.status, 200, JSON.stringify(cancelledOrder.data));
  const removed = await req(`/api/admin/products/${id}`, { method: 'DELETE', cookie: adminCookie });
  assert.equal(removed.status, 200);
  assert.equal((await req(`/api/catalog/products/${slug}`)).status, 404);
  // Historical order snapshot remains intact after permanent product deletion.
  const order = await models.Order.findById(orderId);
  assert.equal(order.items[0].name, 'Lifecycle Onesie');
  assert.equal(order.items[0].sku, 'TEST-ROM-03');
});

test('bulk product deletion permanently removes every selected product', async () => {
  const cookie = await login('upgadmin@test.local', 'AdminPass123!');
  const create = (name, sku) => req('/api/admin/products', {
    method: 'POST',
    cookie,
    json: productPayload({
      name,
      variants: [{ ...productPayload().variants[0], sku }],
    }),
  });
  const first = await create('Bulk Delete Romper One', 'BULK-DEL-01');
  const second = await create('Bulk Delete Romper Two', 'BULK-DEL-02');
  assert.equal(first.status, 201, JSON.stringify(first.data));
  assert.equal(second.status, 201, JSON.stringify(second.data));
  const ids = [first.data.product._id, second.data.product._id];

  const result = await req('/api/admin/products/bulk', {
    method: 'POST', cookie, json: { ids, action: 'delete' },
  });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.equal(result.data.deleted, 2);
  assert.deepEqual(result.data.failures, []);
  assert.equal(await models.Product.countDocuments({ _id: { $in: ids } }), 0);
  assert.equal(await models.ProductVariant.countDocuments({ product: { $in: ids } }), 0);
});

test('product-specific reviews with verified purchase, rating summary and admin moderation', async () => {
  const created = await req('/api/admin/products', { method: 'POST', cookie: adminCookie, json: productPayload({ name: 'Reviewable Onesie' }) });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const id = created.data.product._id;
  const slug = created.data.product.slug;
  const variantId = created.data.variants[0]._id;

  await req('/api/cart/items', { method: 'POST', cookie: customerCookie, json: { productId: id, variantId, quantity: 1 } });
  const checkout = await req('/api/orders/checkout', {
    method: 'POST', cookie: customerCookie,
    json: { shippingAddress: { fullName: 'Upgrade Parent', phone: '9876543210', email: 'upgcust@test.local', line1: '12 Test Street', city: 'Mumbai', state: 'MH', pincode: '400001' } },
  });
  assert.equal(checkout.status, 201, JSON.stringify(checkout.data));
  const orderId = checkout.data.order._id;

  const submitted = await req('/api/profile/reviews', {
    method: 'POST', cookie: customerCookie,
    json: { productId: id, rating: 5, title: 'Super soft', comment: 'Loved the fabric' },
  });
  assert.equal(submitted.status, 201, JSON.stringify(submitted.data));
  assert.equal(submitted.data.review.product, id);
  assert.equal(submitted.data.review.isVerifiedPurchase, true);

  const detail = await req(`/api/catalog/products/${slug}`);
  assert.equal(detail.data.reviewSummary.count, 1);
  assert.equal(detail.data.reviewSummary.average, 5);
  assert.equal(detail.data.reviews[0].isVerifiedPurchase, true);
  assert.equal(detail.data.product.averageRating, 5);

  const adminReviews = await req('/api/admin/reviews', { cookie: adminCookie });
  assert.ok(adminReviews.data.reviews.some((r) => r._id === submitted.data.review._id && r.product.name === 'Reviewable Onesie'));

  const reject = await req(`/api/admin/reviews/${submitted.data.review._id}/moderate`, { method: 'PUT', cookie: adminCookie, json: { isApproved: false } });
  assert.equal(reject.status, 200);
  const afterReject = await req(`/api/catalog/products/${slug}`);
  assert.equal(afterReject.data.reviewSummary.count, 0);
  assert.equal(afterReject.data.product.reviewCount, 0);

  const approve = await req(`/api/admin/reviews/${submitted.data.review._id}/moderate`, { method: 'PUT', cookie: adminCookie, json: { isApproved: true } });
  assert.equal(approve.status, 200);
  assert.equal((await req(`/api/catalog/products/${slug}`)).data.reviewSummary.count, 1);

  const remove = await req(`/api/admin/reviews/${submitted.data.review._id}`, { method: 'DELETE', cookie: adminCookie });
  assert.equal(remove.status, 200);
  assert.equal((await req(`/api/catalog/products/${slug}`)).data.reviewSummary.count, 0);
  // Profile retains no removed reviews, but my-reviews endpoint stays functional.
  assert.equal((await req('/api/profile/my-reviews', { cookie: customerCookie })).data.reviews.length, 0);

  // Reviewing from order history (order detail page flow).
  const orderDetail = await req(`/api/orders/my/${orderId}`, { cookie: customerCookie });
  assert.equal(orderDetail.status, 200);
  assert.equal(orderDetail.data.order._id, orderId);
  assert.deepEqual(orderDetail.data.reviews, []);
  const orderReview = await req('/api/profile/reviews', {
    method: 'POST', cookie: customerCookie,
    json: { productId: id, orderId, rating: 4, title: 'From order history', comment: 'Great fit' },
  });
  assert.equal(orderReview.status, 201, JSON.stringify(orderReview.data));
  assert.equal(orderReview.data.review.order, orderId);
  assert.equal(orderReview.data.review.isVerifiedPurchase, true);
  const orderDetailAfter = await req(`/api/orders/my/${orderId}`, { cookie: customerCookie });
  assert.equal(orderDetailAfter.data.reviews.length, 1);
  assert.equal(orderDetailAfter.data.reviews[0].rating, 4);
  assert.equal(orderDetailAfter.data.reviews[0].product.name, 'Reviewable Onesie');

  const wrongOrder = await req('/api/profile/reviews', {
    method: 'POST', cookie: customerCookie,
    json: { productId: id, orderId: new mongoose.Types.ObjectId().toString(), rating: 5, comment: 'Invalid order' },
  });
  assert.equal(wrongOrder.status, 400);
});
