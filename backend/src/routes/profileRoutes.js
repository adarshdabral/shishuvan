import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../utils/asyncHandler.js';
import { requireAuth } from '../middleware/auth.js';
import { User } from '../models/User.js';
import { Review } from '../models/Review.js';
import { Order } from '../models/Order.js';
import { Product } from '../models/Product.js';
import { HttpError } from '../utils/httpError.js';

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
  const schema = z.object({ productId: z.string(), rating: z.number().int().min(1).max(5), title: z.string().optional().default(''), comment: z.string().optional().default('') });
  const data = schema.parse(req.body);
  const product = await Product.findById(data.productId);
  if (!product) throw new HttpError(404, 'Product not found');
  // verified purchase check
  const purchased = await Order.findOne({ user: req.user._id, paymentStatus: { $in: ['paid','pending'] }, fulfillmentStatus: { $ne: 'cancelled' }, 'items.product': product._id });
  const existing = await Review.findOne({ product: product._id, user: req.user._id });
  if (existing) throw new HttpError(409, 'You have already reviewed this product');
  const review = await Review.create({
    product: product._id, user: req.user._id, order: purchased?._id,
    rating: data.rating, title: data.title, comment: data.comment,
    isVerifiedPurchase: !!purchased, isApproved: true
  });
  // update product rating
  const agg = await Review.aggregate([{ $match: { product: product._id, isApproved: true } }, { $group: { _id: '$product', avg: { $avg: '$rating' }, count: { $sum: 1 } } }]);
  if (agg[0]) { product.averageRating = Math.round(agg[0].avg * 10) / 10; product.reviewCount = agg[0].count; await product.save(); }
  res.status(201).json({ success: true, review });
}));

router.get('/my-reviews', asyncHandler(async (req, res) => {
  const reviews = await Review.find({ user: req.user._id }).populate('product', 'name slug images').sort({ createdAt: -1 });
  res.json({ success: true, reviews });
}));

export default router;
