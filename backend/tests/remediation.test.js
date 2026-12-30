import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';

const DB_PORT = 27097;
const DB_URI = process.env.TEST_MONGODB_URI || `mongodb://127.0.0.1:${DB_PORT}/shishuvan_remediation_test`;
const managesMongo = !process.env.TEST_MONGODB_URI;
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = DB_URI;
process.env.CLIENT_URL = 'http://localhost:3000';
process.env.JWT_ACCESS_SECRET = randomBytes(32).toString('hex');
process.env.JWT_REFRESH_SECRET = randomBytes(32).toString('hex');
process.env.COOKIE_SECURE = 'false';
delete process.env.CASHFREE_ENABLED;

const sleep = ms => new Promise(r => setTimeout(r, ms));
let mongod, server, base, dbpath, models;
let adminCookie = '', customerCookie = '';
let catId, productId, variantId;

async function req(urlPath, { method = 'GET', json, cookie, body, headers = {} } = {}) {
  const res = await fetch(`${base}${urlPath}`, {
    method,
    headers: { ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
    body: json !== undefined ? JSON.stringify(json) : body,
  });
  const setCookies = res.headers.getSetCookie?.() || [];
  const text = await res.text();
  let data = {};
  try { data = JSON.parse(text); } catch { data = { text }; }
  return { status: res.status, data, setCookies };
}
const cookieHeader = setCookies => setCookies.map(c => c.split(';')[0]).join('; ');

before(async () => {
  if (managesMongo) {
    dbpath = fs.mkdtempSync(path.join(os.tmpdir(), 'shishuvan-remediation-'));
    mongod = spawn('mongod', ['--dbpath', dbpath, '--port', String(DB_PORT), '--bind_ip', '127.0.0.1', '--quiet'], { stdio: 'ignore' });
  }
  let connected = false;
  for (let i = 0; i < 60; i++) {
    try { await mongoose.connect(DB_URI, { serverSelectionTimeoutMS: 500 }); connected = true; break; }
    catch { await sleep(250); }
  }
  if (!connected) throw new Error('MongoDB did not start');
  const { app } = await import('../src/server.js');
  server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  base = `http://127.0.0.1:${server.address().port}`;
  models = {
    User: (await import('../src/models/User.js')).User,
    Category: (await import('../src/models/Category.js')).Category,
    Product: (await import('../src/models/Product.js')).Product,
    ProductVariant: (await import('../src/models/ProductVariant.js')).ProductVariant,
    Order: (await import('../src/models/Order.js')).Order,
    Discount: (await import('../src/models/Discount.js')).Discount,
    Coupon: (await import('../src/models/Coupon.js')).Coupon,
    HomeContent: (await import('../src/models/Content.js')).HomeContent,
  };
  const { DEFAULT_HOME_CONTENT } = await import('../src/config/defaultHomeContent.js');
  const { User, Category, HomeContent } = models;
  await Promise.all([
    User.create({ name: 'Rem Admin', username: 'remadmin', email: 'remadmin@test.local', password: 'AdminPass123!', role: 'admin', isActive: true }),
    User.create({ name: 'Rem Customer', username: 'remcust', email: 'remcust@test.local', password: 'CustomerPass123!', role: 'customer', isActive: true }),
  ]);
  HomeContent.create({ key: 'home', content: DEFAULT_HOME_CONTENT, revision: 1 });
  catId = (await Category.create({ name: 'Muslin Wear', slug: 'muslin-wear', isActive: true }))._id.toString();
  const product = await models.Product.create({
    name: 'Remediation Romper', slug: 'remediation-romper', category: catId,
    shortDescription: 'Soft cotton romper', isActive: true, isFeatured: true,
    specifications: [{ key: 'Fabric', value: 'Cotton' }],
    images: [{ url: '/images/ref/prod-romper.webp' }],
  });
  productId = product._id.toString();
  variantId = (await models.ProductVariant.create({
    product: product._id, sku: 'REM-ROM-03', ageGroupLabel: '0-3 months',
    minAgeMonths: 0, maxAgeMonths: 3, price: 349, stock: 12,
  }))._id.toString();
});

after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await mongoose.disconnect();
  if (mongod && mongod.exitCode === null) {
    mongod.kill('SIGTERM'); await sleep(300);
    if (mongod.exitCode === null) mongod.kill('SIGKILL');
  }
  if (dbpath) fs.rmSync(dbpath, { recursive: true, force: true });
});

async function login(identifier, password) {
  const r = await req('/api/auth/login', { method: 'POST', json: { identifier, password } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return cookieHeader(r.setCookies);
}

test('auth bootstrap + guest cart pricing parity with authenticated cart', async () => {
  adminCookie = await login('remadmin@test.local', 'AdminPass123!');
  customerCookie = await login('remcust@test.local', 'CustomerPass123!');
  const guestLine = { productId, variantId, quantity: 1 };
  const guestQuote = await req('/api/catalog/cart-quote', { method: 'POST', json: { items: [guestLine], giftWrap: true, customMessage: 'For baby' } });
  assert.equal(guestQuote.status, 200, JSON.stringify(guestQuote.data));
  assert.equal(guestQuote.data.cart.shippingCharge, 49);
  assert.equal(guestQuote.data.cart.giftWrap, true);
  assert.equal(guestQuote.data.cart.customMessage, 'For baby');
  assert.equal(guestQuote.data.cart.grandTotal,
    guestQuote.data.cart.subtotal + 49 + guestQuote.data.cart.giftWrapCharge + guestQuote.data.cart.customMessageCharge);

  await req('/api/cart/items', { method: 'POST', cookie: customerCookie, json: guestLine });
  await req('/api/cart/extras', { method: 'PUT', cookie: customerCookie, json: { giftWrap: true, customMessage: 'For baby' } });
  const authCart = await req('/api/cart', { cookie: customerCookie });
  assert.equal(authCart.data.cart.shippingCharge, guestQuote.data.cart.shippingCharge);
  assert.equal(authCart.data.cart.giftWrapCharge, guestQuote.data.cart.giftWrapCharge);
  assert.equal(authCart.data.cart.grandTotal, guestQuote.data.cart.grandTotal);
  assert.equal(authCart.data.cart.subtotal, guestQuote.data.cart.subtotal);
  await req('/api/cart', { method: 'DELETE', cookie: customerCookie });

  // Invalid guest quote is rejected (stock + ownership).
  const tooMany = await req('/api/catalog/cart-quote', { method: 'POST', json: { items: [{ ...guestLine, quantity: 99 }] } });
  assert.equal(tooMany.status, 400);
});

test('global age groups: derivation, admin bulk operations and CSV columns', async () => {
  const derived = await req('/api/admin/products/derive-age-groups', { method: 'POST', cookie: adminCookie });
  assert.equal(derived.status, 200);
  const product = await models.Product.findById(productId);
  assert.deepEqual(product.ageGroups, ['0–3M']);
  assert.equal(product.ageGroupSource, 'derived');

  const filter = await req('/api/admin/products?ageGroup=0%E2%80%933M', { cookie: adminCookie });
  assert.equal(filter.data.total, 1);
  const untagged = await req('/api/admin/products?ageGroup=__untagged__', { cookie: adminCookie });
  assert.equal(untagged.data.total, 0);

  const bulk = await req('/api/admin/products/bulk', {
    method: 'POST', cookie: adminCookie,
    json: { ids: [productId], action: 'set_age_groups', ageGroups: ['0–3M', '3–6M'] },
  });
  assert.equal(bulk.status, 200);
  assert.equal(bulk.data.updated, 1);
  const afterBulk = await models.Product.findById(productId);
  assert.deepEqual(afterBulk.ageGroups, ['0–3M', '3–6M']);
  assert.equal(afterBulk.ageGroupSource, 'manual');
  const publicFilter = await req('/api/catalog/products?ageGroup=3%E2%80%936M');
  assert.equal(publicFilter.data.total, 1);

  const template = await req('/api/admin/csv/template', { cookie: adminCookie });
  assert.ok(template.data.text.includes('ageGroups'));
  assert.ok(template.data.text.includes('specifications'));

  const makeCsv = (ageCells, specCells) => [
    'productName,productSlug,categorySlug,variantSku,ageGroupLabel,minAgeMonths,maxAgeMonths,price,stock,ageGroups,specifications',
    `"CSV Romper",csv-romper,muslin-wear,CSV-ROM-01,0-3 months,0,3,399,10,"${ageCells}","${specCells}"`,
  ].join('\n');
  const csvReq = (csv, dryRun = false) => {
    const form = new FormData();
    form.append('file', new Blob([csv], { type: 'text/csv' }), 'products.csv');
    return req(`/api/admin/csv/import?dryRun=${dryRun}`, { method: 'POST', cookie: adminCookie, body: form });
  };
  const bad = await csvReq(makeCsv('Preemie|preemie', 'Fabric:Cotton'), true);
  assert.equal(bad.status, 200, JSON.stringify(bad.data));
  assert.equal(bad.data.summary.failedRows, 1);
  assert.ok(bad.data.errors[0].message.includes('Invalid ageGroups'));

  const good = await csvReq(makeCsv('Preemie|3–6M', 'Fabric:Muslin|Care:Wash cold'));
  assert.equal(good.status, 200, JSON.stringify(good.data));
  assert.equal(good.data.summary.importedRows, 1);
  const csvProduct = await models.Product.findOne({ slug: 'csv-romper' });
  assert.deepEqual(csvProduct.ageGroups, ['Preemie', '3–6M']);
  assert.equal(csvProduct.ageGroupSource, 'manual');
  assert.equal(csvProduct.specifications.length, 2);
});

test('F-05 wishlist, F-06 newsletter, F-08 password recovery and admin users', async () => {
  const addWish = await req('/api/profile/wishlist', { method: 'POST', cookie: customerCookie, json: { productId } });
  assert.equal(addWish.status, 201);
  assert.equal(addWish.data.items.length, 1);
  const dup = await req('/api/profile/wishlist', { method: 'POST', cookie: customerCookie, json: { productId } });
  assert.equal(dup.data.items.length, 1);
  const delWish = await req(`/api/profile/wishlist/${productId}`, { method: 'DELETE', cookie: customerCookie });
  assert.equal(delWish.data.items.length, 0);

  const noConsent = await req('/api/catalog/newsletter/subscribe', { method: 'POST', json: { email: 'parent@test.local', consent: false } });
  assert.equal(noConsent.status, 400);
  const sub = await req('/api/catalog/newsletter/subscribe', { method: 'POST', json: { email: 'Parent@Test.local', consent: true } });
  assert.equal(sub.status, 201);
  const dupSub = await req('/api/catalog/newsletter/subscribe', { method: 'POST', json: { email: 'parent@test.local', consent: true } });
  assert.equal(dupSub.data.alreadySubscribed, true);
  const list = await req('/api/admin/newsletter', { cookie: adminCookie });
  assert.equal(list.data.total, 1);

  const forgot = await req('/api/auth/forgot-password', { method: 'POST', json: { identifier: 'remcust@test.local' } });
  assert.equal(forgot.status, 200);
  assert.ok(forgot.data.devResetToken);
  const badReset = await req('/api/auth/reset-password', { method: 'POST', json: { token: 'x'.repeat(40), password: 'NewPass123!' } });
  assert.equal(badReset.status, 400);
  const reset = await req('/api/auth/reset-password', { method: 'POST', json: { token: forgot.data.devResetToken, password: 'NewPass123!' } });
  assert.equal(reset.status, 200);
  const reused = await req('/api/auth/reset-password', { method: 'POST', json: { token: forgot.data.devResetToken, password: 'AnotherPass123!' } });
  assert.equal(reused.status, 400);
  customerCookie = await login('remcust@test.local', 'NewPass123!');
  const change = await req('/api/profile/password', { method: 'PUT', cookie: customerCookie, json: { currentPassword: 'NewPass123!', newPassword: 'FinalPass123!' } });
  assert.equal(change.status, 200);
  customerCookie = await login('remcust@test.local', 'FinalPass123!');

  const createStaff = await req('/api/admin/users', { method: 'POST', cookie: adminCookie, json: { name: 'Staff User', email: 'staff@test.local', password: 'StaffPass123!', role: 'admin' } });
  assert.equal(createStaff.status, 201);
  const self = (await req('/api/auth/me', { cookie: adminCookie })).data.user;
  const selfDeactivate = await req(`/api/admin/users/${self._id}`, { method: 'PUT', cookie: adminCookie, json: { isActive: false } });
  assert.equal(selfDeactivate.status, 400);
});

test('F-09/F-10/F-11/F-19 customer notifications, cancellation, returns, refunds and review alert', async () => {
  await req('/api/cart/items', { method: 'POST', cookie: customerCookie, json: { productId, variantId, quantity: 1 } });
  const checkout = await req('/api/orders/checkout', {
    method: 'POST', cookie: customerCookie,
    json: { shippingAddress: { fullName: 'Rem Parent', phone: '9876543210', email: 'remcust@test.local', line1: '12 Test Street', city: 'Mumbai', state: 'MH', pincode: '400001' } },
  });
  assert.equal(checkout.status, 201, JSON.stringify(checkout.data));
  const orderId = checkout.data.order._id;
  const verify = await req('/api/orders/verify-payment', {
    method: 'POST', cookie: customerCookie,
    json: { orderId, paymentId: 'pay_sim_remediation', signature: `sim_${checkout.data.payment.orderId}|pay_sim_remediation` },
  });
  assert.equal(verify.status, 200, JSON.stringify(verify.data));

  const inbox = await req('/api/profile/notifications', { cookie: customerCookie });
  assert.ok(inbox.data.notifications.length >= 2);
  assert.ok(inbox.data.unreadCount >= 2);
  await req('/api/profile/notifications/read-all', { method: 'PATCH', cookie: customerCookie });
  assert.equal((await req('/api/profile/notifications', { cookie: customerCookie })).data.unreadCount, 0);

  const transitions = await req(`/api/admin/orders/${orderId}/transitions`, { cookie: adminCookie });
  assert.deepEqual(transitions.data.allowed, ['processing', 'cancelled']);

  const offlineNoRef = await req(`/api/admin/orders/${orderId}/refunds`, {
    method: 'POST', cookie: adminCookie, json: { type: 'offline', reason: 'Customer request' },
  });
  assert.equal(offlineNoRef.status, 400);
  const providerRefund = await req(`/api/admin/orders/${orderId}/refunds`, {
    method: 'POST', cookie: adminCookie, json: { type: 'provider', reason: 'Customer changed mind' },
  });
  assert.equal(providerRefund.status, 201, JSON.stringify(providerRefund.data));
  assert.equal(providerRefund.data.refund.status, 'processed');
  assert.equal((await models.Order.findById(orderId)).paymentStatus, 'refunded');

  // Customer cancellation releases stock; return requests allowed after shipping.
  await req('/api/cart/items', { method: 'POST', cookie: customerCookie, json: { productId, variantId, quantity: 1 } });
  const second = await req('/api/orders/checkout', {
    method: 'POST', cookie: customerCookie,
    json: { shippingAddress: { fullName: 'Rem Parent', phone: '9876543210', email: 'remcust@test.local', line1: '12 Test Street', city: 'Mumbai', state: 'MH', pincode: '400001' } },
  });
  assert.equal(second.status, 201);
  await req('/api/orders/verify-payment', {
    method: 'POST', cookie: customerCookie,
    json: { orderId: second.data.order._id, paymentId: 'pay_sim_second', signature: `sim_${second.data.payment.orderId}|pay_sim_second` },
  });
  const stockBefore = (await models.ProductVariant.findById(variantId)).stock;
  const cancel = await req(`/api/orders/my/${second.data.order._id}/cancel`, { method: 'POST', cookie: customerCookie, json: {} });
  assert.equal(cancel.status, 200, JSON.stringify(cancel.data));
  assert.equal(cancel.data.order.fulfillmentStatus, 'cancelled');
  assert.equal((await models.ProductVariant.findById(variantId)).stock, stockBefore + 1);

  await req('/api/cart/items', { method: 'POST', cookie: customerCookie, json: { productId, variantId, quantity: 1 } });
  const third = await req('/api/orders/checkout', {
    method: 'POST', cookie: customerCookie,
    json: { shippingAddress: { fullName: 'Rem Parent', phone: '9876543210', email: 'remcust@test.local', line1: '12 Test Street', city: 'Mumbai', state: 'MH', pincode: '400001' } },
  });
  assert.equal(third.status, 201);
  await req('/api/orders/verify-payment', {
    method: 'POST', cookie: customerCookie,
    json: { orderId: third.data.order._id, paymentId: 'pay_sim_third', signature: `sim_${third.data.payment.orderId}|pay_sim_third` },
  });
  for (const status of ['processing', 'packed', 'shipped']) {
    const r = await req(`/api/admin/orders/${third.data.order._id}/status`, { method: 'PATCH', cookie: adminCookie, json: { status } });
    assert.equal(r.status, 200, `${status}: ${JSON.stringify(r.data)}`);
  }
  const ret = await req(`/api/orders/my/${third.data.order._id}/return-request`, {
    method: 'POST', cookie: customerCookie, json: { reason: 'Wrong size for my baby' },
  });
  assert.equal(ret.status, 200);
  assert.equal(ret.data.order.fulfillmentStatus, 'return_requested');
  assert.equal((await req(`/api/admin/orders/${third.data.order._id}/transitions`, { cookie: adminCookie })).data.allowed[0], 'returned');

  // Unverified review from a customer with no orders queues for moderation and alerts admins.
  await models.User.create({ name: 'New Reviewer', username: 'remnew', email: 'remnew@test.local', password: 'NewPass123!', role: 'customer', isActive: true });
  const newCustomerCookie = await login('remnew@test.local', 'NewPass123!');
  const pending = await req('/api/profile/reviews', {
    method: 'POST', cookie: newCustomerCookie,
    json: { productId, rating: 4, comment: 'Soft fabric' },
  });
  assert.equal(pending.status, 201);
  assert.equal(pending.data.isApproved, false);
  const adminNotifs = await req('/api/admin/notifications', { cookie: adminCookie });
  assert.ok(adminNotifs.data.notifications.some(n => n.type === 'pending_review'));
});

test('F-15/F-20/F-22 promotions validation, media health and coupon nudge eligibility', async () => {
  const badWindow = await req('/api/admin/coupons', {
    method: 'POST', cookie: adminCookie,
    json: { code: 'BADWIN', type: 'percentage', value: 10, startsAt: '2027-01-01T00:00:00Z', endsAt: '2026-01-01T00:00:00Z' },
  });
  assert.equal(badWindow.status, 400);
  const badPct = await req('/api/admin/discounts', {
    method: 'POST', cookie: adminCookie, json: { name: 'Too much', type: 'percentage', value: 150 },
  });
  assert.equal(badPct.status, 400);
  const scoped = await req('/api/admin/coupons', {
    method: 'POST', cookie: adminCookie,
    json: { code: 'SCOPED', type: 'percentage', value: 10, minOrderValue: 1000, applicableCategories: [new mongoose.Types.ObjectId().toString()] },
  });
  assert.equal(scoped.status, 201);
  const quote = await req('/api/catalog/cart-quote', {
    method: 'POST', json: { items: [{ productId, variantId, quantity: 1 }] },
  });
  assert.equal(quote.data.cart.couponNudge, null);

  const health = await req('/api/admin/media/health', { cookie: adminCookie });
  assert.equal(health.status, 200);
  assert.ok(Array.isArray(health.data.missing));
  assert.equal(health.data.mode, 'local');

  // Admin-assisted recovery when external notifications are skipped.
  const staff = (await req('/api/admin/users', { cookie: adminCookie })).data.users.find(u => u.email === 'staff@test.local');
  const adminReset = await req(`/api/admin/users/${staff._id}/reset-password`, {
    method: 'POST', cookie: adminCookie, json: { newPassword: 'RecoveredPass123!' },
  });
  assert.equal(adminReset.status, 200);
  assert.equal((await login('staff@test.local', 'RecoveredPass123!')).length > 0, true);
});
