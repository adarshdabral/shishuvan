import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import { connectDb } from './config/db.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/authRoutes.js';
import catalogRoutes from './routes/catalogRoutes.js';
import cartRoutes from './routes/cartRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import webhookRoutes from './routes/webhookRoutes.js';
import profileRoutes from './routes/profileRoutes.js';
import adminRoutes from './routes/adminRoutes.js';

export const app = express();

app.set('trust proxy', 1);
app.use(helmet());
app.use(morgan(env.nodeEnv === 'production' ? 'combined' : 'dev'));
const allowedOrigins = new Set(env.clientUrls);
app.use(cors({
  origin(origin, callback) {
    // Allow non-browser/server-to-server requests with no Origin header.
    if (!origin) return callback(null, true);
    if (allowedOrigins.has(origin)) return callback(null, true);
    return callback(null, false);
  },
  credentials: true,
}));
app.use(express.json({
  limit: '1mb',
  verify: (req, _res, buf) => { req.rawBody = buf.toString('utf8'); },
}));
app.use(cookieParser());

const uploadsDir = env.uploadsDir;
// R2 mode stores media remotely; the local directory is only an optional
// legacy-compatibility cache. Local mode requires a writable directory.
if (env.mediaStorage === 'local') {
  if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
  fs.accessSync(uploadsDir, fs.constants.R_OK | fs.constants.W_OK);
}
app.use('/uploads', (req, res, next) => {
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.removeHeader('Content-Security-Policy');
  next();
});
app.use('/uploads', express.static(uploadsDir, { dotfiles: 'deny' }));
app.get('/uploads/:filename', (req, res, next) => {
  const { filename } = req.params;
  if (env.mediaStorage !== 'r2' || !/^[a-zA-Z0-9._-]+$/.test(filename)) return next();
  const localFile = path.join(uploadsDir, filename);
  if (fs.existsSync(localFile)) return next();
  res.redirect(302, `${env.r2PublicBaseUrl}/uploads/${encodeURIComponent(filename)}`);
});

// Baseline protection for the whole API; auth and coupon endpoints get tighter limits.
// Automated E2E runs make many requests from one IP, so relax limits only in test mode.
const isTest = env.nodeEnv === 'test';
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: isTest ? 10_000 : 300,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.path === '/api/health' || req.path === '/api/health/ready',
});
app.use('/api', apiLimiter);

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: isTest ? 1000 : 100, standardHeaders: true, legacyHeaders: false });
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/auth/refresh', authLimiter);

// Prevents automated coupon-code guessing.
const couponLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });
app.use('/api/cart/coupon', couponLimiter);

app.get('/api/health', (_req, res) => res.json({ success: true, status: 'ok', service: 'shishuvan-store-backend' }));
app.get('/api/health/ready', (_req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  res.status(dbReady ? 200 : 503).json({
    success: dbReady,
    status: dbReady ? 'ready' : 'degraded',
    db: dbReady ? 'connected' : 'disconnected',
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/catalog', catalogRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/webhooks', webhookRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/admin', adminRoutes);

app.use(notFound);
app.use(errorHandler);

export async function startServer() {
  await connectDb();
  return app.listen(env.port, () => {
    console.log(`Shishuvan Store API running on http://localhost:${env.port}`);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
