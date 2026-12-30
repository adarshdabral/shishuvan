import { z } from 'zod';
import crypto from 'crypto';
import { User } from '../models/User.js';
import { RefreshToken } from '../models/RefreshToken.js';
import { HttpError } from '../utils/httpError.js';
import { signAccessToken, signRefreshToken, verifyRefreshToken, hashToken } from '../utils/tokens.js';
import { env } from '../config/env.js';
import { Notification } from '../models/Notification.js';
import { PasswordResetToken } from '../models/PasswordResetToken.js';

const registerSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email(),
  phone: z.string().min(8).max(20).optional().or(z.literal('')),
  password: z.string().min(8).max(100),
  username: z.string().min(3).max(40).optional().or(z.literal('')),
});

const loginSchema = z.object({
  identifier: z.string().min(1), // email or username
  password: z.string().min(1),
});

function cookieOptions(maxAgeMs) {
  return {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.cookieSameSite,
    maxAge: maxAgeMs,
    path: '/',
  };
}

// Non-sensitive hint lets the browser skip /auth/me + /auth/refresh on anonymous visits.
// It contains no credentials; the server always verifies the HttpOnly JWT cookies.
const SESSION_HINT_COOKIE = 'shishuvan_session';

function sessionHintOptions(maxAgeMs) {
  return {
    httpOnly: false,
    secure: env.cookieSecure,
    sameSite: env.cookieSameSite,
    maxAge: maxAgeMs,
    path: '/',
  };
}

function clearAuthCookies(res) {
  const base = {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.cookieSameSite,
    path: '/',
  };
  res.clearCookie('accessToken', base);
  res.clearCookie('refreshToken', base);
  res.clearCookie(SESSION_HINT_COOKIE, { ...base, httpOnly: false });
}

function parseExpiryMs(str) {
  // supports simple formats like 15m, 7d, 1h
  const m = String(str).match(/^(\d+)([smhd])$/);
  if (!m) return 15 * 60 * 1000;
  const n = Number(m[1]);
  const unit = m[2];
  const mult = { s: 1000, m: 60000, h: 3600000, d: 86400000 }[unit];
  return n * mult;
}

function tokenPayload(user) {
  return {
    sub: user._id.toString(),
    role: user.role,
    tv: user.tokenVersion,
    jti: crypto.randomUUID(),
  };
}

async function issueTokens(user, req, res) {
  const payload = tokenPayload(user);
  const refreshPayload = tokenPayload(user);
  const accessToken = signAccessToken(payload);
  const refreshToken = signRefreshToken(refreshPayload);
  const refreshHash = hashToken(refreshToken);
  const expiresAt = new Date(Date.now() + parseExpiryMs(env.jwtRefreshExpiresIn));
  await RefreshToken.create({
    user: user._id,
    tokenHash: refreshHash,
    expiresAt,
    createdByIp: req.ip,
  });
  res.cookie('accessToken', accessToken, cookieOptions(parseExpiryMs(env.jwtAccessExpiresIn)));
  res.cookie('refreshToken', refreshToken, cookieOptions(parseExpiryMs(env.jwtRefreshExpiresIn)));
  res.cookie(SESSION_HINT_COOKIE, '1', sessionHintOptions(parseExpiryMs(env.jwtRefreshExpiresIn)));
}

export async function forgotPassword(req, res) {
  const schema = z.object({ identifier: z.string().trim().min(1).max(120) });
  const { identifier } = schema.parse(req.body);
  const normalized = identifier.toLowerCase();
  const user = await User.findOne({ $or: [{ email: normalized }, { username: normalized }] });
  let devResetToken;
  if (user && user.isActive) {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    await PasswordResetToken.updateMany({ user: user._id, usedAt: null }, { $set: { usedAt: new Date() } });
    await PasswordResetToken.create({
      user: user._id, tokenHash, expiresAt: new Date(Date.now() + 30 * 60 * 1000), createdByIp: req.ip,
    });
    const webhookUrl = (process.env.NOTIFICATION_WEBHOOK_URL || '').trim();
    if (webhookUrl && env.nodeEnv !== 'test') {
      try {
        await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ channel: 'password_reset', email: user.email, token: rawToken }),
          signal: AbortSignal.timeout(5000),
        });
      } catch (error) { console.error('Password reset webhook failed:', error?.message || error); }
    } else if (env.nodeEnv !== 'production') {
      // Local development only: no email provider is configured, so surface the
      // single-use token to make the recovery flow testable without exposing it in production.
      devResetToken = rawToken;
    }
  }
  res.json({
    success: true,
    message: 'If an account matches that email or username, a password reset link has been issued.',
    ...(devResetToken ? { devResetToken } : {}),
  });
}

export async function resetPassword(req, res) {
  const schema = z.object({
    token: z.string().min(20).max(200),
    password: z.string().min(8).max(100),
  });
  const { token, password } = schema.parse(req.body);
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const record = await PasswordResetToken.findOne({ tokenHash, usedAt: null });
  if (!record || record.expiresAt <= new Date()) throw new HttpError(400, 'This reset link is invalid or has expired');
  const user = await User.findById(record.user).select('+password');
  if (!user || !user.isActive) throw new HttpError(400, 'This reset link is invalid');
  user.password = password;
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();
  record.usedAt = new Date();
  await record.save();
  await RefreshToken.deleteMany({ user: user._id });
  clearAuthCookies(res);
  res.json({ success: true, message: 'Password updated. Please sign in with your new password.' });
}

export async function register(req, res) {
  const data = registerSchema.parse(req.body);
  const existing = await User.findOne({ email: data.email.toLowerCase() });
  if (existing) throw new HttpError(409, 'An account with this email already exists');
  if (data.username) {
    const existingU = await User.findOne({ username: data.username.toLowerCase() });
    if (existingU) throw new HttpError(409, 'This username is already taken');
  }
  const user = await User.create({
    name: data.name.trim(),
    email: data.email.toLowerCase(),
    username: data.username ? data.username.toLowerCase() : undefined,
    phone: data.phone || '',
    password: data.password,
    role: 'customer',
  });
  await Notification.create({
    type: 'new_customer',
    title: 'New customer registration',
    message: `${user.name} (${user.email}) created an account.`,
    link: `/admin/customers`,
    meta: { userId: user._id },
  });
  await issueTokens(user, req, res);
  res.status(201).json({ success: true, user: user.toSafeObject() });
}

export async function login(req, res) {
  const data = loginSchema.parse(req.body);
  const identifier = data.identifier.toLowerCase().trim();
  const user = await User.findOne({
    $or: [{ email: identifier }, { username: identifier }],
  }).select('+password');
  if (!user) throw new HttpError(401, 'Invalid email/username or password');
  const ok = await user.comparePassword(data.password);
  if (!ok) throw new HttpError(401, 'Invalid email/username or password');
  if (!user.isActive) throw new HttpError(403, 'Your account is inactive. Please contact support.');
  user.lastLoginAt = new Date();
  await user.save();
  await issueTokens(user, req, res);
  res.json({ success: true, user: user.toSafeObject() });
}

export async function me(req, res) {
  res.json({ success: true, user: req.user.toSafeObject() });
}

export async function refresh(req, res) {
  const token = req.cookies?.refreshToken;
  if (!token) throw new HttpError(401, 'Session expired. Please log in again.');
  let decoded;
  try {
    decoded = verifyRefreshToken(token);
  } catch {
    throw new HttpError(401, 'Session expired. Please log in again.');
  }
  const tokenHash = hashToken(token);
  const stored = await RefreshToken.findOne({ tokenHash });
  if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
    throw new HttpError(401, 'Session expired. Please log in again.');
  }
  const user = await User.findById(decoded.sub);
  if (!user || !user.isActive || user.tokenVersion !== decoded.tv) {
    throw new HttpError(401, 'Session is no longer valid.');
  }
  // rotate refresh token
  stored.revokedAt = new Date();
  const refreshPayload = tokenPayload(user);
  const newRefresh = signRefreshToken(refreshPayload);
  stored.replacedByTokenHash = hashToken(newRefresh);
  await stored.save();
  await RefreshToken.create({
    user: user._id,
    tokenHash: hashToken(newRefresh),
    expiresAt: new Date(Date.now() + parseExpiryMs(env.jwtRefreshExpiresIn)),
    createdByIp: req.ip,
  });
  const accessToken = signAccessToken(tokenPayload(user));
  res.cookie('accessToken', accessToken, cookieOptions(parseExpiryMs(env.jwtAccessExpiresIn)));
  res.cookie('refreshToken', newRefresh, cookieOptions(parseExpiryMs(env.jwtRefreshExpiresIn)));
  res.cookie(SESSION_HINT_COOKIE, '1', sessionHintOptions(parseExpiryMs(env.jwtRefreshExpiresIn)));
  res.json({ success: true, user: user.toSafeObject() });
}

export async function logout(req, res) {
  const token = req.cookies?.refreshToken;
  if (token) {
    const tokenHash = hashToken(token);
    await RefreshToken.findOneAndUpdate({ tokenHash }, { revokedAt: new Date() });
  }
  clearAuthCookies(res);
  res.json({ success: true, message: 'Logged out' });
}

export async function logoutAll(req, res) {
  // increment tokenVersion to invalidate all access tokens; revoke refresh tokens
  await User.findByIdAndUpdate(req.user._id, { $inc: { tokenVersion: 1 } });
  await RefreshToken.updateMany({ user: req.user._id, revokedAt: null }, { revokedAt: new Date() });
  clearAuthCookies(res);
  res.json({ success: true, message: 'Logged out from all sessions' });
}
