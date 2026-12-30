import dotenv from 'dotenv';
dotenv.config();

const required = (key, fallback = undefined) => {
  const val = process.env[key] ?? fallback;
  if (val === undefined || val === '') {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(`Missing required env: ${key}`);
    }
    return fallback;
  }
  return val;
};

const normalizeSameSite = (value) => {
  const v = String(value || 'lax').toLowerCase();
  if (v === 'none' || v === 'strict' || v === 'lax') return v;
  return 'lax';
};

const parseOrigins = (...values) => {
  const origins = values
    .flatMap((value) => String(value || '').split(','))
    .map((value) => value.trim())
    .filter(Boolean);
  return [...new Set(origins)];
};

import path from 'path';

const nodeEnv = process.env.NODE_ENV || 'development';
// Production uses Cloudflare R2 so every uploaded asset is globally available
// to all visitors and survives restarts/redeploys. Local disk storage is kept
// for development and tests only.
const mediaStorage = process.env.MEDIA_STORAGE || (nodeEnv === 'production' ? 'r2' : 'local');
if (!['local', 'r2'].includes(mediaStorage)) {
  throw new Error('MEDIA_STORAGE must be either "local" or "r2"');
}
const uploadsDir = path.resolve(process.env.MEDIA_UPLOADS_DIR || process.env.UPLOADS_DIR || path.join(process.cwd(), 'uploads'));
const r2AccountId = process.env.R2_ACCOUNT_ID || '';
const r2AccessKeyId = process.env.R2_ACCESS_KEY_ID || '';
const r2SecretAccessKey = process.env.R2_SECRET_ACCESS_KEY || '';
const r2BucketName = process.env.R2_BUCKET_NAME || '';
const r2PublicBaseUrl = (process.env.R2_PUBLIC_BASE_URL || '').replace(/\/+$/, '');
if (mediaStorage === 'r2') {
  const missing = [
    ['R2_ACCOUNT_ID', r2AccountId],
    ['R2_ACCESS_KEY_ID', r2AccessKeyId],
    ['R2_SECRET_ACCESS_KEY', r2SecretAccessKey],
    ['R2_BUCKET_NAME', r2BucketName],
    ['R2_PUBLIC_BASE_URL', r2PublicBaseUrl],
  ].filter(([, value]) => !value).map(([key]) => key);
  if (missing.length) throw new Error(`Missing required R2 media environment: ${missing.join(', ')}`);
  let publicUrl;
  try { publicUrl = new URL(r2PublicBaseUrl); } catch { throw new Error('R2_PUBLIC_BASE_URL must be a valid HTTPS URL'); }
  if (publicUrl.protocol !== 'https:' || publicUrl.search || publicUrl.hash || publicUrl.username || publicUrl.password) {
    throw new Error('R2_PUBLIC_BASE_URL must be an HTTPS URL without credentials, query, or fragment');
  }
}
const cookieSameSite = normalizeSameSite(process.env.COOKIE_SAMESITE || 'lax');
const cookieSecure = process.env.COOKIE_SECURE === 'true' || nodeEnv === 'production';
// Browsers reject SameSite=None cookies without Secure; force secure in that case.
const safeCookieSecure = cookieSameSite === 'none' ? true : cookieSecure;
const clientUrls = parseOrigins(
  process.env.CLIENT_URLS,
  process.env.CLIENT_URL,
  nodeEnv !== 'production' ? 'http://localhost:3000' : ''
);

export const env = {
  nodeEnv,
  mediaStorage,
  uploadsDir,
  r2AccountId,
  r2AccessKeyId,
  r2SecretAccessKey,
  r2BucketName,
  r2PublicBaseUrl,
  port: Number(process.env.PORT || 5001),
  mongoUri: required('MONGODB_URI', 'mongodb://127.0.0.1:27017/shishuvan_store'),
  clientUrl: clientUrls[0] || required('CLIENT_URL', 'http://localhost:3000'),
  clientUrls,
  jwtAccessSecret: required('JWT_ACCESS_SECRET', 'dev-access-secret-change-me'),
  jwtRefreshSecret: required('JWT_REFRESH_SECRET', 'dev-refresh-secret-change-me'),
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  // HTTPS is mandatory in production; never send auth cookies over plain HTTP.
  cookieSecure: safeCookieSecure,
  cookieSameSite,
  adminSeedUsername: process.env.ADMIN_SEED_USERNAME || 'admin',
  adminSeedEmail: process.env.ADMIN_SEED_EMAIL || 'admin@shishuvanstore.com',
  adminSeedPassword: process.env.ADMIN_SEED_PASSWORD || 'Admin@12345',
  customerSeedUsername: process.env.CUSTOMER_SEED_USERNAME || 'customer',
  customerSeedEmail: process.env.CUSTOMER_SEED_EMAIL || 'customer@shishuvanstore.com',
  customerSeedPassword: process.env.CUSTOMER_SEED_PASSWORD || 'Customer@12345',
  // Cashfree Hosted Web Checkout (new orders). Legacy Razorpay keys are kept
  // only for historical order/payment records and admin-assisted refunds.
  cashfreeClientId: process.env.CASHFREE_APP_ID || process.env.CASHFREE_CLIENT_ID || '',
  cashfreeClientSecret: process.env.CASHFREE_SECRET_KEY || process.env.CASHFREE_CLIENT_SECRET || '',
  cashfreeWebhookSecret: process.env.CASHFREE_WEBHOOK_SECRET || '',
  cashfreeEnv: process.env.CASHFREE_ENV || (nodeEnv === 'production' ? 'production' : 'sandbox'),
  cashfreeReturnUrl: process.env.CASHFREE_RETURN_URL || '',
  cashfreeNotifyUrl: process.env.CASHFREE_NOTIFY_URL || '',
  razorpayKeyId: process.env.RAZORPAY_KEY_ID || '',
  razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET || '',
  razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
};
