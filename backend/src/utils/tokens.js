import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { env } from '../config/env.js';

export function signAccessToken(payload) {
  return jwt.sign(payload, env.jwtAccessSecret, { expiresIn: env.jwtAccessExpiresIn });
}
export function signRefreshToken(payload) {
  return jwt.sign(payload, env.jwtRefreshSecret, { expiresIn: env.jwtRefreshExpiresIn });
}
export function verifyAccessToken(token) {
  return jwt.verify(token, env.jwtAccessSecret);
}
export function verifyRefreshToken(token) {
  return jwt.verify(token, env.jwtRefreshSecret);
}
export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}
