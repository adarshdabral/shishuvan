import mongoose from 'mongoose';
import { z } from 'zod';
import { User } from '../models/User.js';
import { Order } from '../models/Order.js';
import { ActivityLog } from '../models/ActivityLog.js';
import { RefreshToken } from '../models/RefreshToken.js';
import { PasswordResetToken } from '../models/PasswordResetToken.js';
import { HttpError } from '../utils/httpError.js';
import { roundMoney } from '../utils/pricing.js';

export async function listUsers(req, res) {
  const { q = '', role = '' } = req.query;
  const filter = {};
  if (role && ['admin', 'customer'].includes(role)) filter.role = role;
  if (q) {
    const rx = new RegExp(String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: rx }, { email: rx }, { username: rx }];
  }
  const users = await User.find(filter).select('-password').sort({ createdAt: -1 }).limit(200);
  const stats = await Order.aggregate([
    { $match: { user: { $in: users.map(u => u._id) } } },
    { $group: { _id: '$user', orders: { $sum: 1 }, spend: { $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, '$grandTotal', 0] } } } },
  ]);
  const byUser = new Map(stats.map(s => [String(s._id), s]));
  res.json({ success: true, users: users.map(u => ({
    ...u.toObject(), orders: byUser.get(String(u._id))?.orders || 0,
    spend: roundMoney(byUser.get(String(u._id))?.spend || 0),
  })) });
}

export async function createUser(req, res) {
  const schema = z.object({
    name: z.string().trim().min(2).max(80),
    email: z.string().trim().email(),
    username: z.string().trim().min(3).max(40).optional().or(z.literal('')),
    password: z.string().min(8).max(100),
    role: z.enum(['customer', 'admin']).default('customer'),
  });
  const data = schema.parse(req.body);
  const email = data.email.toLowerCase();
  if (await User.findOne({ email })) throw new HttpError(409, 'An account with this email already exists');
  if (data.username && await User.findOne({ username: data.username.toLowerCase() })) throw new HttpError(409, 'This username is already taken');
  const user = await User.create({
    name: data.name, email, username: data.username ? data.username.toLowerCase() : undefined,
    password: data.password, role: data.role, isActive: true,
  });
  await ActivityLog.create({ actor: req.user._id, action: 'create', entityType: 'User', entityId: user._id.toString(), summary: `Created ${user.role} account ${user.email}` });
  res.status(201).json({ success: true, user: user.toSafeObject() });
}

export async function updateUser(req, res) {
  const schema = z.object({
    name: z.string().trim().min(2).max(80).optional(),
    phone: z.string().max(20).optional(),
    isActive: z.boolean().optional(),
    role: z.enum(['customer', 'admin']).optional(),
  });
  const data = schema.parse(req.body);
  const user = await User.findById(req.params.id);
  if (!user) throw new HttpError(404, 'User not found');
  if (String(user._id) === String(req.user._id)) {
    if (data.isActive === false) throw new HttpError(400, 'You cannot deactivate your own account');
    if (data.role && data.role !== 'admin') throw new HttpError(400, 'You cannot remove your own admin role');
  }
  if (user.role === 'admin' && (data.role === 'customer' || data.isActive === false)) {
    const activeAdmins = await User.countDocuments({ role: 'admin', isActive: true });
    if (activeAdmins <= 1) throw new HttpError(400, 'At least one active administrator must remain');
  }
  Object.assign(user, data);
  await user.save();
  await ActivityLog.create({ actor: req.user._id, action: 'update', entityType: 'User', entityId: user._id.toString(), summary: `Updated account ${user.email}` });
  res.json({ success: true, user: user.toSafeObject() });
}

// Admin-assisted account recovery when external email/SMS delivery is not configured.
export async function resetUserPassword(req, res) {
  const schema = z.object({ newPassword: z.string().min(8).max(100) });
  const { newPassword } = schema.parse(req.body);
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid user ID');
  const user = await User.findById(req.params.id);
  if (!user) throw new HttpError(404, 'User not found');
  if (String(user._id) === String(req.user._id)) {
    throw new HttpError(400, 'Use the change-password form in your account to update your own password');
  }
  user.password = newPassword;
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();
  await Promise.all([
    RefreshToken.deleteMany({ user: user._id }),
    PasswordResetToken.updateMany({ user: user._id, usedAt: null }, { $set: { usedAt: new Date() } }),
  ]);
  await ActivityLog.create({
    actor: req.user._id, action: 'reset_password', entityType: 'User', entityId: user._id.toString(),
    summary: `Admin reset password for ${user.email}; active sessions revoked`,
  });
  res.json({ success: true, message: 'Password reset and active sessions revoked.' });
}
