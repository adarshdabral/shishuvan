#!/usr/bin/env node
// Production readiness preflight. Never prints secret values.
// Usage:
//   node scripts/checkProd.js                       # environment/secret preflight
//   node scripts/checkProd.js --url https://api...  # + live readiness & CMS checks

import dotenv from 'dotenv';
dotenv.config();

const args = process.argv.slice(2);
const urlFlag = args.indexOf('--url');
const target = urlFlag >= 0 ? args[urlFlag + 1] : process.env.PREFLIGHT_URL || '';

const errors = [];
const warnings = [];
const fail = (ok, message) => { if (!ok) errors.push(message); };
const warn = (ok, message) => { if (!ok) warnings.push(message); };
const isPlaceholder = (v) => !v || /change[-_]?me|example\.com|changeme|your[_-]|placeholder|dev[-_]secret/i.test(v);

for (const key of ['MONGODB_URI', 'CLIENT_URL', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']) {
  fail(Boolean(process.env[key]), `Missing required environment variable: ${key}`);
}
fail(!isPlaceholder(process.env.JWT_ACCESS_SECRET), 'JWT_ACCESS_SECRET uses a default/placeholder value');
fail(!isPlaceholder(process.env.JWT_REFRESH_SECRET), 'JWT_REFRESH_SECRET uses a default/placeholder value');
fail(
  process.env.JWT_ACCESS_SECRET !== process.env.JWT_REFRESH_SECRET,
  'JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct',
);
fail(
  (process.env.JWT_ACCESS_SECRET || '').length >= 32 && (process.env.JWT_REFRESH_SECRET || '').length >= 32,
  'JWT secrets should be at least 32 characters of random data',
);

const clientUrl = (process.env.CLIENT_URL || '').split(',')[0].trim();
let parsedClient;
try { parsedClient = new URL(clientUrl); } catch { /* reported below */ }
fail(parsedClient?.protocol === 'https:', 'CLIENT_URL must be an https:// URL (use the exact production frontend origin)');
fail(Boolean(parsedClient?.hostname), 'CLIENT_URL must include a hostname (never "*")');

const mongoUri = process.env.MONGODB_URI || '';
fail(mongoUri.startsWith('mongodb://') || mongoUri.startsWith('mongodb+srv://'), 'MONGODB_URI must be a mongodb:// or mongodb+srv:// URI');
fail(!mongoUri.includes('localhost') && !mongoUri.includes('127.0.0.1'), 'MONGODB_URI must not point to localhost in production');

const secureCookie = process.env.COOKIE_SECURE === 'true' || process.env.NODE_ENV === 'production';
fail(secureCookie, 'COOKIE_SECURE=true is required so auth cookies only travel over HTTPS');
fail(process.env.COOKIE_SAMESITE !== 'none' || secureCookie, 'COOKIE_SAMESITE=none requires secure cookies');

// Media must be in Cloudflare R2 in production so uploads are shared
// globally across all users and survive restarts/redeploys.
const mediaStorage = process.env.MEDIA_STORAGE || 'r2';
fail(mediaStorage === 'r2', 'MEDIA_STORAGE=r2 is required so uploaded media is shared for all users in production');
for (const key of ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET_NAME', 'R2_PUBLIC_BASE_URL']) {
  fail(Boolean(process.env[key]) && !isPlaceholder(process.env[key]), `Missing or placeholder R2 variable: ${key}`);
}
fail((process.env.R2_PUBLIC_BASE_URL || '').startsWith('https://'), 'R2_PUBLIC_BASE_URL must be an HTTPS URL');

// Cashfree Hosted Web Checkout requires app credentials and a webhook secret.
// Without them checkout fails cleanly with 503.
const cashfreeAppId = process.env.CASHFREE_APP_ID || process.env.CASHFREE_CLIENT_ID || '';
const cashfreeSecret = process.env.CASHFREE_SECRET_KEY || process.env.CASHFREE_CLIENT_SECRET || '';
const cashfreeWebhookSecret = process.env.CASHFREE_WEBHOOK_SECRET || '';
const paymentKeys = [cashfreeAppId, cashfreeSecret, cashfreeWebhookSecret];
if (paymentKeys.every(value => Boolean(value) && !isPlaceholder(value))) {
  fail(
    cashfreeAppId !== cashfreeSecret
    && cashfreeSecret !== cashfreeWebhookSecret,
    'Cashfree credentials and webhook secret must be distinct',
  );
  fail(cashfreeSecret.length >= 20, 'Cashfree secret is too short');
  fail(['sandbox', 'production'].includes(process.env.CASHFREE_ENV || (process.env.NODE_ENV === 'production' ? 'production' : 'sandbox')),
    'CASHFREE_ENV must be "sandbox" or "production"');
} else {
  warn(false, 'Live payments are not configured; checkout will return 503 until Cashfree credentials are set');
}
warn(!process.env.NOTIFICATION_WEBHOOK_URL, 'External customer notifications are not configured; using in-app inbox and admin-assisted password recovery');
warn(!process.env.RAZORPAY_KEY_ID, 'Legacy Razorpay credentials are configured; new orders use Cashfree, and Razorpay is used only for historical refunds');

warn(process.env.NODE_ENV === 'production', 'NODE_ENV is not "production"');
warn(
  process.env.ADMIN_SEED_PASSWORD !== 'Admin@12345' && process.env.CUSTOMER_SEED_PASSWORD !== 'Customer@12345',
  'Default seed passwords are configured. Override ADMIN_SEED_PASSWORD and CUSTOMER_SEED_PASSWORD before going live.',
);

async function checkLive() {
  let base;
  try { base = new URL(target).origin; } catch { errors.push(`Invalid --url: ${target}`); return; }
  try {
    const health = await fetch(`${base}/api/health/ready`, { signal: AbortSignal.timeout(8000) });
    const body = await health.json().catch(() => ({}));
    fail(health.status === 200 && body.db === 'connected', `/api/health/ready returned ${health.status} (db: ${body.db || 'unknown'})`);
  } catch (e) {
    errors.push(`Could not reach ${base}/api/health/ready: ${e.message}`);
  }
  try {
    const landing = await fetch(`${base}/api/catalog/landing`, { signal: AbortSignal.timeout(8000) });
    const body = await landing.json().catch(() => ({}));
    fail(landing.status === 200 && body.success === true, `/api/catalog/landing returned ${landing.status}`);
    fail(Boolean(body.home?.hero?.titleBefore && body.home?.brandStory?.chapters?.length), 'Homepage CMS content is not seeded');
    fail(Array.isArray(body.featuredProducts), 'Landing contract missing featuredProducts');
  } catch (e) {
    errors.push(`Could not reach ${base}/api/catalog/landing: ${e.message}`);
  }
}

if (target) await checkLive();

for (const w of warnings) console.warn(`WARN: ${w}`);
if (errors.length) {
  for (const e of errors) console.error(`FAIL: ${e}`);
  process.exit(1);
}
console.log(`PASS: production preflight OK${target ? ` (live checks against ${new URL(target).origin})` : ' (environment)'}`);
