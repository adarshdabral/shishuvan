import { z } from 'zod';
import { User } from '../models/User.js';
import { Order } from '../models/Order.js';
import { Payment } from '../models/Payment.js';
import { Product } from '../models/Product.js';
import { ProductVariant } from '../models/ProductVariant.js';
import { InventoryMovement } from '../models/InventoryMovement.js';
import { Notification } from '../models/Notification.js';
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
import { withOptionalTransaction } from '../utils/withOptionalTransaction.js';

// ---------- ORDERS ----------
const allowedTransitions = {
  pending_payment: ['confirmed', 'cancelled'],
  confirmed: ['processing', 'cancelled'],
  processing: ['packed', 'cancelled'],
  packed: ['shipped', 'cancelled'],
  shipped: ['out_for_delivery', 'delivered', 'cancelled'],
  out_for_delivery: ['delivered', 'cancelled'],
  delivered: ['returned'],
  cancelled: [],
  returned: [],
};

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
  const payment = await Payment.findOne({ order: order._id }).sort({ createdAt: -1 });
  res.json({ success: true, order, payment });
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
          for (const item of order.items) {
            const variantQuery = ProductVariant.findById(item.variant);
            if (session) variantQuery.session(session);
            const variant = await variantQuery;
            if (!variant) throw new HttpError(409, `Cannot release stock for missing variant ${item.sku}`);
            const updated = await ProductVariant.findOneAndUpdate(
              { _id: variant._id },
              { $inc: { stock: item.quantity } },
              { new: true, ...(session ? { session } : {}) }
            );
            if (!updated) throw new HttpError(409, `Stock could not be released for ${item.sku}`);
            await InventoryMovement.create([{
              product: item.product, variant: item.variant, sku: item.sku,
              previousQuantity: updated.stock - item.quantity, newQuantity: updated.stock, delta: item.quantity,
              reason: `Stock released due to order cancellation (${order.orderNumber})`,
              type: 'order_release', actor: req.user._id, order: order._id,
            }], session ? { session } : {});
          }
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
  await Notification.create({ type: status === 'cancelled' ? 'cancellation' : 'order_update', title: `Order ${order.orderNumber} updated`, message: `Status changed to ${status}. ${note || ''}`.trim(), link: `/admin/orders/${order._id}` });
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
        for (const item of order.items) {
          const variantQuery = ProductVariant.findById(item.variant);
          if (session) variantQuery.session(session);
          const variant = await variantQuery;
          if (!variant) throw new HttpError(409, `Cannot release stock for missing variant ${item.sku}`);
          const updated = await ProductVariant.findOneAndUpdate(
            { _id: variant._id },
            { $inc: { stock: item.quantity } },
            { new: true, ...(session ? { session } : {}) }
          );
          if (!updated) throw new HttpError(409, `Stock could not be released for ${item.sku}`);
          await InventoryMovement.create([{
            product: item.product, variant: item.variant, sku: item.sku,
            previousQuantity: updated.stock - item.quantity, newQuantity: updated.stock, delta: item.quantity,
            reason: `Stock released due to refund (${order.orderNumber})`,
            type: 'order_release', actor: req.user._id, order: order._id,
          }], session ? { session } : {});
        }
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
  await Notification.create({ type: 'payment_status', title: `Payment status updated`, message: `Order ${order.orderNumber} payment is now ${status}.`, link: `/admin/orders/${order._id}` });
  res.json({ success: true, order });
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
  Object.assign(discount, discountUpdateSchema.parse(req.body));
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
  const item = await Model.findByIdAndUpdate(id, cmsBodySchema.parse(req.body), { new: true, runValidators: true });
  if (!item) throw new HttpError(404, 'Item not found');
  res.json({ success: true, item });
}
export async function deleteCms(req, res) {
  const { type, id } = req.params;
  const Model = cmsModel(type);
  if (!Model) throw new HttpError(400, 'Invalid CMS type');
  await Model.findByIdAndDelete(id);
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
