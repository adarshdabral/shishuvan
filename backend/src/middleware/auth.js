import { verifyAccessToken } from '../utils/tokens.js';
import { HttpError } from '../utils/httpError.js';
import { User } from '../models/User.js';

export async function requireAuth(req, _res, next) {
  try {
    const token = req.cookies?.accessToken;
    if (!token) throw new HttpError(401, 'Authentication required');
    const decoded = verifyAccessToken(token);
    const user = await User.findById(decoded.sub).select('-password');
    if (!user || !user.isActive) throw new HttpError(401, 'Invalid or inactive account');
    if (user.tokenVersion !== decoded.tv) throw new HttpError(401, 'Session is no longer valid');
    req.user = user;
    next();
  } catch (err) {
    if (err instanceof HttpError) return next(err);
    return next(new HttpError(401, 'Authentication required'));
  }
}

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(new HttpError(401, 'Authentication required'));
    if (!roles.includes(req.user.role)) return next(new HttpError(403, 'You do not have access to this resource'));
    next();
  };
}
