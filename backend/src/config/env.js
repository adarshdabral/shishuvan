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

const nodeEnv = process.env.NODE_ENV || 'development';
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
  cashfreeEnabled: process.env.CASHFREE_ENABLED === 'true',
  cashfreeAppId: process.env.CASHFREE_APP_ID || '',
  cashfreeSecretKey: process.env.CASHFREE_SECRET_KEY || '',
  cashfreeEnv: process.env.CASHFREE_ENV || 'sandbox',
  cashfreeWebhookSecret: process.env.CASHFREE_WEBHOOK_SECRET || '',
};
