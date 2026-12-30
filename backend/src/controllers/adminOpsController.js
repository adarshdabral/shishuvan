import { z } from 'zod';
import { User } from '../models/User.js';
import { Order } from '../models/Order.js';
import { Payment } from '../models/Payment.js';
import { Product } from '../models/Product.js';
import { ProductVariant } from '../models/ProductVariant.js';
import { InventoryMovement } from '../models/InventoryMovement.js';
import { Notification } from '../models/Notification.js';
import { Refund } from '../models/Refund.js';
import { ActivityLog } from '../models/ActivityLog.js';
import { Coupon, CouponRedemption } from '../models/Coupon.js';
import { Discount } from '../models/Discount.js';
import { CarouselItem, FAQ, Testimonial, FeaturedProduct } from '../models/Content.js';
import { Review } from '../models/Review.js';
import { HttpError } from '../utils/httpError.js';
import { roundMoney } from '../utils/pricing.js';
import { invalidateDiscountCache } from '../services/discountService.js';
import { getStoreSettings, updateStoreSettings } from '../services/settingsService.js';
import { getHomeContentRecord, saveHomeContent, resetHomeContent } from '../services/homeContentService.js';
import { cleanupRemovedMedia } from '../services/mediaCleanupService.js';
import { withOptionalTransaction } from '../utils/withOptionalTransaction.js';
import { notifyCustomer, notifyAdmin } from '../services/notificationService.js';
import { createProviderRefund as createCashfreeRefund } from '../services/cashfreeService.js';
import { createProviderRefund as createLegacyRazorpayRefund } from '../services/razorpayService.js';

// ---------- ORDERS ----------
const allowedTransitions = {
  pending_payment: ['confirmed', 'cancelled'],
  confirmed: ['processing', 'cancelled'],
  processing: ['packed', 'cancelled'],
  packed: ['shipped', 'cancelled'],
  shipped: ['out_for_delivery', 'delivered', 'cancelled', 'return_requested'],
  out_for_delivery: ['delivered', 'cancelled', 'return_requested'],
  delivered: ['return_requested'],
  return_requested: ['returned'],
  cancelled: [],
  returned: [],
};

export async function getAllowedTransitions(req, res) {
  const order = await Order.findById(req.params.id);
  if (!order) throw new HttpError(404, 'Order not found');
  res.json({ success: true, current: order.fulfillmentStatus, allowed: allowedTransitions[order.fulfillmentStatus] || [] });
}

export async function listOrders(req, res) {
  const { q, fulfillmentStatus, paymentStatus, page='1', limit='20', sort='newest' } = req.query;
  const filter = {};
  if (fulfillmentStatus) filter.fulfillmentStatus = fulfillmentStatus;
  if (paymentStatus) filter.paymentStatus = paymentStatus;
  if (q) {
    const rx = new RegExp(String(q).trim().replace(/[.*+?^${}()|[\]\\]/g,'\\$&'), 'i');
    filter.$or = [{ orderNumber: rx }, { 'shippingAddress.fullName': rx }, { 'shippingAddress.email': rx }, { 'shippingAddress.phone': rx }];
  }
  const pageNum = Math.max(1, parseInt(page,10)||1);
  const limitNum = Math.min(100, parseInt(limit,10)||20);
  const sortMap = { newest: { createdAt: -1 }, oldest: { createdAt: 1 }, amount_desc: { grandTotal: -1 }, amount_asc: { grandTotal: 1 } };
  const [orders, total] = await Promise.all([
    Order.find(filter).populate('user','name email').sort(sortMap[sort] || sortMap.newest).skip((pageNum-1)*limitNum).limit(limitNum),
    Order.countDocuments(filter)
  ]);
  res.json({ success: true, orders, total, page: pageNum, pages: Math.ceil(total/limitNum) });
}

export async function getOrder(req, res) {
  const order = await Order.findById(req.params.id).populate('user','name email phone');
  if (!order) throw new HttpError(404, 'Order not found');
  const [payment, refunds] = await Promise.all([
    Payment.findOne({ order: order._id }).sort({ createdAt: -1 }),
    Refund.find({ order: order._id }).sort({ createdAt: -1 }),
  ]);
  res.json({ success: true, order, payment, refunds });
}

// Releases reserved stock using live variants when available, and falls back to
// order snapshots if a product/variant was permanently deleted after settlement.
async function releaseOrderStock(order, reason, actor, session) {
  for (const item of order.items) {
    const variant = await ProductVariant.findById(item.variant).session(session || null);
    let previousQuantity = Number(item.quantity) || 0;
    let newQuantity = previousQuantity;
    if (variant) {
      previousQuantity = variant.stock;
      const updated = await ProductVariant.findOneAndUpdate(
        { _id: variant._id },
        { $inc: { stock: item.quantity } },
        { new: true, ...(session ? { session } : {}) }
      );
      if (!updated) throw new HttpError(409, `Stock could not be released for ${item.sku}`);
      newQuantity = updated.stock;
    }
    await InventoryMovement.create([{
      product: item.product, variant: item.variant, sku: item.sku,
      previousQuantity, newQuantity, delta: item.quantity,
      reason, type: 'order_release', actor, order: order._id,
    }], session ? { session } : {});
  }
}

export async function updateOrderStatus(req, res) {
  const schema = z.object({ status: z.string(), note: z.string().optional().default('') });
  const { status, note } = schema.parse(req.body);
  let order;
  await withOptionalTransaction(async (session) => {
    const orderQuery = Order.findById(req.params.id);
    if (session) orderQuery.session(session);
    order = await orderQuery;
    if (!order) throw new HttpError(404, 'Order not found');
    const allowed = allowedTransitions[order.fulfillmentStatus] || [];
    if (!allowed.includes(status)) throw new HttpError(400, `Cannot change status from ${order.fulfillmentStatus} to ${status}`);

    if (status === 'cancelled') {
      const eligibleForRelease = ['pending_payment', 'confirmed', 'processing', 'packed'].includes(order.fulfillmentStatus);
      if ((order.inventoryStatus || 'reserved') === 'reserved') {
        if (eligibleForRelease) {
          await releaseOrderStock(order, `Stock released due to order cancellation (${order.orderNumber})`, req.user._id, session);
          order.inventoryStatus = 'released';
        } else {
          order.inventoryStatus = 'committed';
        }
      }
      order.cancelledAt = new Date();
    }

    if (status === 'delivered') {
      order.deliveredAt = new Date();
      if ((order.inventoryStatus || 'reserved') === 'reserved') order.inventoryStatus = 'committed';
      if (order.paymentStatus === 'paid') {
        for (const item of order.items) {
          await Product.findByIdAndUpdate(
            item.product,
            { $inc: { totalSold: item.quantity } },
            session ? { session } : {}
          );
        }
      }
    }

    order.fulfillmentStatus = status;
    order.statusHistory.push({ status, note, actor: req.user._id, at: new Date() });
    await order.save(session ? { session } : {});
  });
  await ActivityLog.create({ actor: req.user._id, action: 'order_status_update', entityType: 'Order', entityId: order._id.toString(), summary: `Order ${order.orderNumber} status changed to ${status}` });
  await notifyAdmin({ type: status === 'cancelled' ? 'cancellation' : 'order_update', title: `Order ${order.orderNumber} updated`, message: `Status changed to ${status}. ${note || ''}`.trim(), link: `/admin/orders/${order._id}` });
  const customerMessages = {
    confirmed: 'Your order is confirmed and being prepared.',
    processing: 'Your order is being processed.',
    packed: 'Your order is packed and ready for dispatch.',
    shipped: 'Your order is on its way.',
    out_for_delivery: 'Your order is out for delivery.',
    delivered: 'Your order has been delivered. We hope your little one loves it!',
    cancelled: 'Your order was cancelled. Reserved items have been released.',
    return_requested: 'We have received your return request and will follow up shortly.',
    returned: 'Your return has been processed.',
  };
  await notifyCustomer({
    user: order.user,
    type: 'order_status',
    title: `Order ${order.orderNumber}: ${status.replace(/_/g, ' ')}`,
    message: customerMessages[status] || `Order status updated to ${status.replace(/_/g, ' ')}.`,
    link: `/account/orders/${order._id}`,
  });
  res.json({ success: true, order });
}

export async function updatePaymentStatus(req, res) {
  const schema = z.object({ status: z.enum(['pending','paid','failed','refund_pending','partially_refunded','refunded']), note: z.string().optional().default('') });
  const { status, note } = schema.parse(req.body);
  let order;
  await withOptionalTransaction(async (session) => {
    const orderQuery = Order.findById(req.params.id);
    if (session) orderQuery.session(session);
    order = await orderQuery;
    if (!order) throw new HttpError(404, 'Order not found');

    if (status === 'refunded' && (order.inventoryStatus || 'reserved') === 'reserved') {
      const eligibleForRelease = ['pending_payment', 'confirmed', 'processing', 'packed'].includes(order.fulfillmentStatus);
      if (eligibleForRelease) {
        await releaseOrderStock(order, `Stock released due to refund (${order.orderNumber})`, req.user._id, session);
        order.inventoryStatus = 'released';
      } else if (['shipped', 'out_for_delivery', 'delivered', 'returned'].includes(order.fulfillmentStatus)) {
        order.inventoryStatus = 'committed';
      }
    }

    order.paymentStatus = status;
    if (status === 'paid' && order.fulfillmentStatus === 'pending_payment') {
      order.fulfillmentStatus = 'confirmed';
      order.statusHistory.push({ status: 'confirmed', note: 'Payment marked as paid. Order confirmed.', actor: req.user._id, at: new Date() });
    }
    await order.save(session ? { session } : {});
    await Payment.findOneAndUpdate(
      { order: order._id },
      { status, verifiedAt: status === 'paid' ? new Date() : undefined, rawResponse: { note, updatedByAdmin: String(req.user._id), at: new Date().toISOString() } },
      { sort: { createdAt: -1 }, ...(session ? { session } : {}) }
    );
  });
  await ActivityLog.create({ actor: req.user._id, action: 'payment_status_update', entityType: 'Order', entityId: order._id.toString(), summary: `Order ${order.orderNumber} payment status changed to ${status}. ${note}` });
  await notifyAdmin({ type: 'payment_status', title: `Payment status updated`, message: `Order ${order.orderNumber} payment is now ${status}.`, link: `/admin/orders/${order._id}` });
  await notifyCustomer({
    user: order.user,
    type: 'payment_status',
    title: `Payment update for ${order.orderNumber}`,
    message: `Your payment status is now ${status.replace(/_/g, ' ')}.`,
    link: `/account/orders/${order._id}`,
  });
  res.json({ success: true, order });
}

export async function createOrderRefund(req, res) {
  const schema = z.object({
    amount: z.number().positive().optional(),
    type: z.enum(['provider', 'offline']),
    reference: z.string().trim().max(200).optional().default(''),
    reason: z.string().trim().min(3).max(500),
  });
  const data = schema.parse(req.body);
  const order = await Order.findById(req.params.id);
  if (!order) throw new HttpError(404, 'Order not found');
  const payment = await Payment.findOne({ order: order._id }).sort({ createdAt: -1 });
  if (!payment || !['paid', 'partially_refunded', 'refund_pending'].includes(payment.status)) {
    throw new HttpError(400, 'There is no confirmed payment available to refund');
  }
  const existing = await Refund.find({ order: order._id });
  const refundedSoFar = roundMoney(existing.reduce((s, r) => s + r.amount, 0));
  const refundable = roundMoney(order.grandTotal - refundedSoFar);
  if (refundable <= 0) throw new HttpError(400, 'This order has already been fully refunded');
  const amount = roundMoney(data.amount ?? refundable);
  if (amount > refundable) throw new HttpError(400, `Refund cannot exceed the remaining refundable amount of ₹${refundable}`);
  if (data.type === 'offline' && data.reference.length < 3) {
    throw new HttpError(400, 'An offline refund requires a settlement reference (e.g. bank/UTR reference)');
  }

  let providerRefundId = '';
  let refundStatus = 'processed';
  if (data.type === 'provider') {
    if (!payment.providerPaymentId) throw new HttpError(400, 'No provider payment ID is available for an automatic refund');
    try {
      // Historical Razorpay orders keep their original provider for refunds;
      // all newer orders are refunded through Cashfree.
      const result = payment.provider === 'razorpay'
        ? await createLegacyRazorpayRefund({ paymentId: payment.providerPaymentId, amountInr: amount, reason: data.reason })
        : await createCashfreeRefund({
            orderId: payment.providerOrderId,
            paymentId: payment.providerPaymentId,
            amountInr: amount,
            reason: data.reason,
          });
      providerRefundId = result.id;
      refundStatus = result.status;
    } catch (error) {
      throw new HttpError(502, `Payment provider refused the refund: ${error.message}`);
    }
  }

  const refund = await Refund.create({
    order: order._id, payment: payment._id, user: order.user, amount,
    type: data.type, status: refundStatus, providerRefundId,
    reference: data.reference, reason: data.reason, actor: req.user._id,
  });

  if (refundStatus === 'processed') {
    const totalAfter = roundMoney(refundedSoFar + amount);
    const finalStatus = totalAfter >= order.grandTotal ? 'refunded' : 'partially_refunded';
    await withOptionalTransaction(async (session) => {
      const o = await Order.findById(order._id).session(session);
      const p = await Payment.findById(payment._id).session(session);
      if (o && p) {
        o.paymentStatus = finalStatus;
        if ((o.inventoryStatus || 'reserved') === 'reserved'
          && ['pending_payment', 'confirmed', 'processing', 'packed'].includes(o.fulfillmentStatus)) {
          await releaseOrderStock(o, `Stock released due to refund (${o.orderNumber})`, req.user._id, session);
        }
        await o.save({ session });
        p.status = finalStatus;
        p.rawResponse = { ...(p.rawResponse || {}), refundId: providerRefundId || data.reference, refundAmount: amount, updatedByAdmin: String(req.user._id) };
        await p.save({ session });
      }
    });
    await notifyCustomer({
      user: order.user, type: 'refund',
      title: `Refund processed for ${order.orderNumber}`,
      message: `A refund of ₹${amount} has been recorded (${data.type === 'provider' ? 'payment provider' : 'offline settlement'}).`,
      link: `/account/orders/${order._id}`,
    });
  }
  await notifyAdmin({ type: 'refund', title: `Refund for ${order.orderNumber}`, message: `₹${amount} (${data.type}, ${refundStatus}). ${data.reason}`, link: `/admin/orders/${order._id}` });
  await ActivityLog.create({ actor: req.user._id, action: 'refund', entityType: 'Order', entityId: order._id.toString(), summary: `Refund ₹${amount} (${data.type}) for ${order.orderNumber}` });
  res.status(201).json({ success: true, refund, order: await Order.findById(order._id) });
}

// ---------- CUSTOMERS ----------
export async function listCustomers(req, res) {
  const { q, page='1', limit='20' } = req.query;
  const filter = { role: 'customer' };
  if (q) {
    const rx = new RegExp(String(q).trim().replace(/[.*+?^${}()|[\]\\]/g,'\\$&'), 'i');
    filter.$or = [{ name: rx }, { email: rx }, { phone: rx }];
  }
  const pageNum = Math.max(1, parseInt(page,10)||1);
  const limitNum = Math.min(100, parseInt(limit,10)||20);
  const [users, total] = await Promise.all([
    User.find(filter).select('-password').sort({ createdAt: -1 }).skip((pageNum-1)*limitNum).limit(limitNum),
    User.countDocuments(filter)
  ]);
  // aggregate order stats
  const ids = users.map(u=>u._id);
  const stats = await Order.aggregate([
    { $match: { user: { $in: ids } } },
    { $group: { _id: '$user', totalOrders: { $sum: 1 }, totalSpend: { $sum: { $cond: [{ $eq: ['$paymentStatus','paid'] }, '$grandTotal', 0] } }, lastOrderDate: { $max: '$createdAt' }, firstOrderDate: { $min: '$createdAt' }, cancellations: { $sum: { $cond: [{ $eq: ['$fulfillmentStatus','cancelled'] }, 1, 0] } } } }
  ]);
  const byUser = new Map(stats.map(s => [String(s._id), s]));
  res.json({ success: true, customers: users.map(u => {
    const s = byUser.get(String(u._id));
    return { ...u.toObject(), totalOrders: s?.totalOrders || 0, totalSpend: roundMoney(s?.totalSpend || 0), lastOrderDate: s?.lastOrderDate || null, firstOrderDate: s?.firstOrderDate || null, cancellations: s?.cancellations || 0 };
  }), total, page: pageNum, pages: Math.ceil(total/limitNum) });
}

export async function getCustomer(req, res) {
  const user = await User.findOne({ _id: req.params.id, role: 'customer' }).select('-password');
  if (!user) throw new HttpError(404, 'Customer not found');
  const orders = await Order.find({ user: user._id }).sort({ createdAt: -1 });
  const paidOrders = orders.filter(o => o.paymentStatus === 'paid' && o.fulfillmentStatus !== 'cancelled');
  const totalSpend = roundMoney(paidOrders.reduce((s,o)=>s+o.grandTotal,0));
  const totalOrders = orders.length;
  const avgOrderValue = paidOrders.length ? roundMoney(totalSpend/paidOrders.length) : 0;
  const lastOrderDate = orders[0]?.createdAt || null;
  const firstOrderDate = orders[orders.length-1]?.createdAt || null;
  const cancellations = orders.filter(o=>o.fulfillmentStatus==='cancelled').length;
  const productsPurchased = [...new Set(orders.flatMap(o => o.items.map(i => i.name)))];
  const segment = totalOrders === 0 ? 'new' : (totalOrders >= 3 ? 'frequent' : 'returning');
  res.json({ success: true, customer: user, stats: { totalOrders, totalSpend, avgOrderValue, firstOrderDate, lastOrderDate, cancellations, productsPurchasedCount: productsPurchased.length, segment }, orders });
}

// ---------- PROMOTION VALIDATION ----------
function validatePromotionWindow(data) {
  if (data.startsAt && data.endsAt && new Date(data.startsAt) > new Date(data.endsAt)) {
    throw new HttpError(400, 'startsAt must be before endsAt');
  }
  if (data.type === 'percentage' && data.value != null && data.value > 100) {
    throw new HttpError(400, 'Percentage value cannot exceed 100');
  }
}

// ---------- COUPONS ----------
export async function listCoupons(_req, res) {
  const coupons = await Coupon.find().sort({ createdAt: -1 });
  res.json({ success: true, coupons });
}
export async function createCoupon(req, res) {
  const schema = z.object({
    code: z.string().min(3).max(40), description: z.string().optional().default(''), type: z.enum(['percentage','fixed']), value: z.number().min(0),
    minOrderValue: z.number().min(0).optional().default(0), maxDiscountAmount: z.number().min(0).nullable().optional(), startsAt: z.string().nullable().optional(), endsAt: z.string().nullable().optional(),
    usageLimit: z.number().int().min(1).nullable().optional(), perCustomerLimit: z.number().int().min(1).nullable().optional(), isActive: z.boolean().optional().default(true),
    applicableCategories: z.array(z.string()).optional().default([]), applicableProducts: z.array(z.string()).optional().default([]),
  }).strict();
  const data = schema.parse(req.body);
  validatePromotionWindow(data);
  const coupon = await Coupon.create({ ...data, code: data.code.toUpperCase().trim(), startsAt: data.startsAt || null, endsAt: data.endsAt || null });
  await ActivityLog.create({ actor: req.user._id, action: 'create', entityType: 'Coupon', entityId: coupon._id.toString(), summary: `Created coupon ${coupon.code}` });
  res.status(201).json({ success: true, coupon });
}
const couponUpdateSchema = z.object({
  code: z.string().min(3).optional(),
  description: z.string().optional(),
  type: z.enum(['percentage', 'fixed']).optional(),
  value: z.number().min(0).optional(),
  minOrderValue: z.number().min(0).optional(),
  maxDiscountAmount: z.number().min(0).nullable().optional(),
  startsAt: z.string().nullable().optional(),
  endsAt: z.string().nullable().optional(),
  usageLimit: z.number().int().min(1).nullable().optional(),
  perCustomerLimit: z.number().int().min(1).nullable().optional(),
  isActive: z.boolean().optional(),
  applicableCategories: z.array(z.string()).optional(),
  applicableProducts: z.array(z.string()).optional(),
}).strict();

export async function updateCoupon(req, res) {
  const coupon = await Coupon.findById(req.params.id);
  if (!coupon) throw new HttpError(404, 'Coupon not found');
  const data = couponUpdateSchema.parse(req.body);
  validatePromotionWindow({ ...coupon.toObject(), ...data });
  if (data.code) data.code = data.code.toUpperCase().trim();
  Object.assign(coupon, data);
  await coupon.save();
  res.json({ success: true, coupon });
}
export async function deleteCoupon(req, res) {
  await Coupon.findByIdAndDelete(req.params.id);
  res.json({ success: true });
}
export async function couponStats(req, res) {
  const redemptions = await CouponRedemption.find({ coupon: req.params.id }).populate('user','name email').populate('order','orderNumber grandTotal createdAt');
  const totalDiscount = roundMoney(redemptions.reduce((s,r)=>s+r.discountAmount,0));
  res.json({ success: true, redemptions, totalDiscount, count: redemptions.length });
}

// ---------- DISCOUNTS (automatic) ----------
export async function listDiscounts(_req, res) {
  const discounts = await Discount.find().sort({ createdAt: -1 });
  res.json({ success: true, discounts });
}
export async function createDiscount(req, res) {
  const schema = z.object({
    name: z.string().min(2), description: z.string().optional().default(''), type: z.enum(['percentage','fixed']), value: z.number().min(0),
    minOrderValue: z.number().min(0).optional().default(0), maxDiscountAmount: z.number().min(0).nullable().optional(), startsAt: z.string().nullable().optional(), endsAt: z.string().nullable().optional(),
    isActive: z.boolean().optional().default(true), applicableProducts: z.array(z.string()).optional().default([]), applicableCategories: z.array(z.string()).optional().default([]),
    applicableAgeGroups: z.array(z.string()).optional().default([]), priority: z.number().optional().default(0)
  }).strict();
  const data = schema.parse(req.body);
  validatePromotionWindow(data);
  const discount = await Discount.create({ ...data, startsAt: data.startsAt || null, endsAt: data.endsAt || null });
  invalidateDiscountCache();
  res.status(201).json({ success: true, discount });
}

const discountUpdateSchema = z.object({
  name: z.string().min(2).optional(), description: z.string().optional(), type: z.enum(['percentage','fixed']).optional(),
  value: z.number().min(0).optional(), minOrderValue: z.number().min(0).optional(), maxDiscountAmount: z.number().min(0).nullable().optional(),
  startsAt: z.string().nullable().optional(), endsAt: z.string().nullable().optional(), isActive: z.boolean().optional(),
  applicableProducts: z.array(z.string()).optional(), applicableCategories: z.array(z.string()).optional(),
  applicableAgeGroups: z.array(z.string()).optional(), priority: z.number().optional(),
}).strict();

export async function updateDiscount(req, res) {
  const discount = await Discount.findById(req.params.id);
  if (!discount) throw new HttpError(404, 'Discount not found');
  const data = discountUpdateSchema.parse(req.body);
  validatePromotionWindow({ ...discount.toObject(), ...data });
  Object.assign(discount, data);
  await discount.save();
  invalidateDiscountCache();
  res.json({ success: true, discount });
}
export async function deleteDiscount(req, res) {
  await Discount.findByIdAndDelete(req.params.id);
  invalidateDiscountCache();
  res.json({ success: true });
}

// ---------- CMS ----------
function cmsModel(type) {
  const map = { carousel: CarouselItem, faq: FAQ, testimonial: Testimonial, featured: FeaturedProduct };
  return map[type];
}
export async function listCms(req, res) {
  const { type } = req.params;
  const Model = cmsModel(type);
  if (!Model) throw new HttpError(400, 'Invalid CMS type');
  let query = Model.find().sort({ sortOrder: 1, createdAt: -1 });
  if (type === 'featured') query = query.populate({ path: 'product', populate: { path: 'category' } });
  const items = await query;
  res.json({ success: true, items });
}
const cmsBodySchema = z.object({
  title: z.string().optional(),
  subtitle: z.string().optional(),
  imageUrl: z.string().min(1).optional(),
  ctaText: z.string().optional(),
  ctaLink: z.string().optional(),
  question: z.string().min(1).optional(),
  answer: z.string().min(1).optional(),
  customerName: z.string().min(1).optional(),
  message: z.string().min(1).optional(),
  rating: z.number().int().min(1).max(5).optional(),
  avatarUrl: z.string().optional(),
  product: z.string().optional(),
  sortOrder: z.number().optional(),
  isActive: z.boolean().optional(),
}).strict();

export async function createCms(req, res) {
  const { type } = req.params;
  const Model = cmsModel(type);
  if (!Model) throw new HttpError(400, 'Invalid CMS type');
  const item = await Model.create(cmsBodySchema.parse(req.body));
  res.status(201).json({ success: true, item });
}
export async function updateCms(req, res) {
  const { type, id } = req.params;
  const Model = cmsModel(type);
  if (!Model) throw new HttpError(400, 'Invalid CMS type');
  const data = cmsBodySchema.parse(req.body);
  const item = await Model.findById(id);
  if (!item) throw new HttpError(404, 'Item not found');
  const previous = item.toObject();
  Object.assign(item, data);
  await item.validate();
  await cleanupRemovedMedia(previous, item.toObject(), {
    ...(type === 'carousel' ? { carousels: [item._id] } : {}),
    ...(type === 'testimonial' ? { testimonials: [item._id] } : {}),
  });
  await item.save();
  res.json({ success: true, item });
}
export async function deleteCms(req, res) {
  const { type, id } = req.params;
  const Model = cmsModel(type);
  if (!Model) throw new HttpError(400, 'Invalid CMS type');
  const item = await Model.findById(id);
  if (item) {
    await cleanupRemovedMedia(item.toObject(), [], {
      ...(type === 'carousel' ? { carousels: [item._id] } : {}),
      ...(type === 'testimonial' ? { testimonials: [item._id] } : {}),
    });
    await item.deleteOne();
  }
  res.json({ success: true });
}

// ---------- HOMEPAGE CONTENT (SINGLETON) ----------
export async function getAdminHomeContent(_req, res) {
  res.json({ success: true, ...(await getHomeContentRecord()) });
}
export async function updateAdminHomeContent(req, res) {
  const data = await saveHomeContent(req.body, req.body?.revision);
  res.json({ success: true, ...data });
}
export async function restoreAdminHomeContent(_req, res) {
  const data = await resetHomeContent();
  res.json({ success: true, ...data });
}

// ---------- STORE SETTINGS ----------
export async function getSettings(_req, res) {
  res.json({ success: true, settings: await getStoreSettings() });
}

const settingsUpdateSchema = z.object({
  giftWrap: z.object({
    enabled: z.boolean().optional(),
    price: z.number().min(0).max(100000).optional(),
    label: z.string().max(80).optional(),
    description: z.string().max(300).optional(),
  }).strict().optional(),
  customMessage: z.object({
    enabled: z.boolean().optional(),
    price: z.number().min(0).max(100000).optional(),
    maxLength: z.number().int().min(1).max(500).optional(),
    label: z.string().max(80).optional(),
    description: z.string().max(300).optional(),
  }).strict().optional(),
}).strict();

export async function updateSettings(req, res) {
  const data = settingsUpdateSchema.parse(req.body);
  if (!data.giftWrap && !data.customMessage) throw new HttpError(400, 'No settings provided');
  const settings = await updateStoreSettings(data);
  await ActivityLog.create({ actor: req.user._id, action: 'update', entityType: 'Settings', entityId: 'store', summary: 'Updated store settings (gift wrap / custom message pricing)' });
  res.json({ success: true, settings });
}

// ---------- NOTIFICATIONS ----------
export async function listNotifications(_req, res) {
  const notifications = await Notification.find().sort({ createdAt: -1 }).limit(100);
  const unreadCount = await Notification.countDocuments({ isRead: false });
  res.json({ success: true, notifications, unreadCount });
}
export async function markNotificationRead(req, res) {
  await Notification.findByIdAndUpdate(req.params.id, { isRead: true });
  res.json({ success: true });
}
export async function markAllNotificationsRead(_req, res) {
  await Notification.updateMany({ isRead: false }, { isRead: true });
  res.json({ success: true });
}
