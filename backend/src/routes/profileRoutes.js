import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { asyncHandler } from '../utils/asyncHandler.js';
import { requireAuth } from '../middleware/auth.js';
import { User } from '../models/User.js';
import { Review } from '../models/Review.js';
import { Order } from '../models/Order.js';
import { Product } from '../models/Product.js';
import { recomputeProductRating } from '../services/reviewService.js';
import { notifyAdmin } from '../services/notificationService.js';
import { HttpError } from '../utils/httpError.js';
import { Wishlist } from '../models/Wishlist.js';
import { CustomerNotification } from '../models/CustomerNotification.js';
import { RefreshToken } from '../models/RefreshToken.js';

const router = Router();
router.use(requireAuth);

router.get('/me', asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  res.json({ success: true, user: user.toSafeObject() });
}));

router.put('/me', asyncHandler(async (req, res) => {
  const schema = z.object({ name: z.string().min(2).optional(), phone: z.string().optional() });
  const data = schema.parse(req.body);
  const user = await User.findById(req.user._id);
  if (data.name) user.name = data.name;
  if (data.phone !== undefined) user.phone = data.phone;
  await user.save();
  res.json({ success: true, user: user.toSafeObject() });
}));

router.post('/addresses', asyncHandler(async (req, res) => {
  const schema = z.object({
    label: z.string().optional(), fullName: z.string().optional(), phone: z.string().optional(),
    line1: z.string().min(3), line2: z.string().optional().default(''), city: z.string().min(2),
    state: z.string().min(2), pincode: z.string().min(4), country: z.string().optional().default('India'),
    isDefault: z.boolean().optional().default(false)
  });
  const data = schema.parse(req.body);
  const user = await User.findById(req.user._id);
  if (data.isDefault) user.addresses.forEach(a => { a.isDefault = false; });
  if (user.addresses.length === 0) data.isDefault = true;
  user.addresses.push(data);
  await user.save();
  res.json({ success: true, addresses: user.addresses });
}));

router.put('/addresses/:addressId', asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  const addr = user.addresses.id(req.params.addressId);
  if (!addr) throw new HttpError(404, 'Address not found');
  const data = req.body;
  if (data.isDefault) user.addresses.forEach(a => { a.isDefault = false; });
  Object.assign(addr, data);
  await user.save();
  res.json({ success: true, addresses: user.addresses });
}));

router.delete('/addresses/:addressId', asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  const addr = user.addresses.id(req.params.addressId);
  if (!addr) throw new HttpError(404, 'Address not found');
  addr.deleteOne();
  if (user.addresses.length > 0 && !user.addresses.some(a => a.isDefault)) user.addresses[0].isDefault = true;
  await user.save();
  res.json({ success: true, addresses: user.addresses });
}));

// Reviews
router.post('/reviews', asyncHandler(async (req, res) => {
  if (req.user.role !== 'customer') throw new HttpError(403, 'Only customers can submit reviews');
  const schema = z.object({
    productId: z.string(),
    orderId: z.string().optional(),
    rating: z.number().int().min(1).max(5),
    title: z.string().optional().default(''),
    comment: z.string().optional().default(''),
  });
  const data = schema.parse(req.body);
  const product = await Product.findById(data.productId);
  if (!product || !product.isActive || product.isArchived) throw new HttpError(404, 'Product not found');
  // verified purchase check (optionally tied to the specific order being reviewed)
  const purchaseQuery = {
    user: req.user._id,
    paymentStatus: { $in: ['paid', 'pending'] },
    fulfillmentStatus: { $ne: 'cancelled' },
    'items.product': product._id,
  };
  let purchased;
  if (data.orderId) {
    if (!mongoose.isValidObjectId(data.orderId)) throw new HttpError(400, 'Invalid order ID');
    purchased = await Order.findOne({ ...purchaseQuery, _id: data.orderId });
    if (!purchased) throw new HttpError(400, 'This order does not contain that product or is not eligible for review');
  } else {
    purchased = await Order.findOne(purchaseQuery);
  }
  const existing = await Review.findOne({ product: product._id, user: req.user._id });
  if (existing) throw new HttpError(409, 'You have already reviewed this product');
  // Verified buyers publish immediately; other reviews await admin moderation.
  const isApproved = !!purchased;
  const review = await Review.create({
    product: product._id, user: req.user._id, order: purchased?._id,
    rating: data.rating, title: data.title, comment: data.comment,
    isVerifiedPurchase: !!purchased, isApproved
  });
  if (isApproved) await recomputeProductRating(product._id);
  else await notifyAdmin({ type: 'pending_review', title: 'Review awaiting moderation', message: `${req.user.name} reviewed ${product.name} (${data.rating}★).`, link: '/admin/reviews' });
  res.status(201).json({ success: true, review, isApproved, message: isApproved ? 'Review published. Thank you!' : 'Review submitted for moderation. It will appear publicly once approved.' });
}));

router.get('/my-reviews', asyncHandler(async (req, res) => {
  const reviews = await Review.find({ user: req.user._id }).populate('product', 'name slug images').sort({ createdAt: -1 });
  res.json({ success: true, reviews });
}));

// Password change (revokes other sessions)
router.put('/password', asyncHandler(async (req, res) => {
  const schema = z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(8).max(100) });
  const { currentPassword, newPassword } = schema.parse(req.body);
  const user = await User.findById(req.user._id).select('+password');
  if (!user || !(await user.comparePassword(currentPassword))) throw new HttpError(400, 'Current password is incorrect');
  user.password = newPassword;
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();
  await RefreshToken.deleteMany({ user: user._id });
  res.json({ success: true, message: 'Password changed. Please sign in again.' });
}));

// Persistent wishlist
router.get('/wishlist', asyncHandler(async (req, res) => {
  const items = await Wishlist.find({ user: req.user._id }).populate({
    path: 'product', select: 'name slug shortDescription images isActive isArchived ageGroups',
    populate: { path: 'category', select: 'name slug' }
  }).sort({ createdAt: -1 });
  res.json({ success: true, items: items.filter(i => i.product && i.product.isActive && !i.product.isArchived) });
}));
router.post('/wishlist', asyncHandler(async (req, res) => {
  const schema = z.object({ productId: z.string().regex(/^[a-f\d]{24}$/i) });
  const { productId } = schema.parse(req.body);
  const product = await Product.findById(productId);
  if (!product || !product.isActive || product.isArchived) throw new HttpError(404, 'Product not found');
  await Wishlist.findOneAndUpdate({ user: req.user._id, product: productId }, {}, { upsert: true, new: true });
  const items = await Wishlist.find({ user: req.user._id }).populate('product', 'name slug images');
  res.status(201).json({ success: true, items });
}));
router.delete('/wishlist/:productId', asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.productId)) throw new HttpError(400, 'Invalid product ID');
  await Wishlist.deleteOne({ user: req.user._id, product: req.params.productId });
  const items = await Wishlist.find({ user: req.user._id }).populate('product', 'name slug images');
  res.json({ success: true, items });
}));

// Customer notification inbox
router.get('/notifications', asyncHandler(async (req, res) => {
  const [notifications, unreadCount] = await Promise.all([
    CustomerNotification.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(50),
    CustomerNotification.countDocuments({ user: req.user._id, readAt: null }),
  ]);
  res.json({ success: true, notifications, unreadCount });
}));
router.patch('/notifications/read-all', asyncHandler(async (req, res) => {
  await CustomerNotification.updateMany({ user: req.user._id, readAt: null }, { $set: { readAt: new Date() } });
  res.json({ success: true });
}));

export default router;
