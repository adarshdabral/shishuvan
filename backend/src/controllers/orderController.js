import { z } from 'zod';
import mongoose from 'mongoose';
import { randomBytes } from 'crypto';
import { Cart } from '../models/Cart.js';
import { Order } from '../models/Order.js';
import { Payment } from '../models/Payment.js';
import { Product } from '../models/Product.js';
import { ProductVariant } from '../models/ProductVariant.js';
import { InventoryMovement } from '../models/InventoryMovement.js';
import { Notification } from '../models/Notification.js';
import { Coupon, CouponRedemption } from '../models/Coupon.js';
import { HttpError } from '../utils/httpError.js';
import { getActiveAutomaticDiscountForItem, validateCoupon } from '../services/discountService.js';
import { getStoreSettings, resolveExtras } from '../services/settingsService.js';
import { roundMoney, computeShipping } from '../utils/pricing.js';
import { env } from '../config/env.js';

function makeOrderNumber() {
  const d = new Date();
  const ymd = d.toISOString().slice(0,10).replace(/-/g,'');
  const rand = randomBytes(4).toString('hex').toUpperCase();
  return `SV-${ymd}-${rand}`;
}

const addressSchema = z.object({
  fullName: z.string().min(2),
  phone: z.string().min(8),
  email: z.string().email(),
  line1: z.string().min(3),
  line2: z.string().optional().default(''),
  city: z.string().min(2),
  state: z.string().min(2),
  pincode: z.string().min(4),
  country: z.string().min(2).default('India'),
});

export async function checkout(req, res) {
  const schema = z.object({
    shippingAddress: addressSchema,
    couponCode: z.string().optional().nullable(),
    saveAddress: z.boolean().optional().default(false),
    paymentMethod: z.string().optional().default('cashfree'),
  });
  const body = schema.parse(req.body);
  // Orders are created with a pending payment record. No live charge is made
  // until Cashfree is enabled and a signed server-side flow is in place.

  const cart = await Cart.findOne({ user: req.user._id });
  if (!cart || cart.items.length === 0) throw new HttpError(400, 'Your cart is empty');

  // We do stock checks + order creation. Use a transaction when available.
  let order;
  const place = async (sessionArg) => {
    const session = sessionArg || undefined;
      // Revalidate items
      const orderItems = [];
      let subtotal = 0;
      let discountTotal = 0;

      for (const item of cart.items) {
        const product = await Product.findById(item.product).session(session);
        const variant = await ProductVariant.findById(item.variant).session(session);
        if (!product || !product.isActive) throw new HttpError(400, `Product "${item.nameSnapshot || 'item'}" is no longer available`);
        if (!variant || !variant.isActive) throw new HttpError(400, `Selected variant for "${product.name}" is no longer available`);
        if (String(variant.product) !== String(product._id)) throw new HttpError(400, 'Cart contains an invalid product variant');
        if (variant.stock < item.quantity) throw new HttpError(400, `Insufficient stock for ${product.name} (${variant.ageGroupLabel}). Only ${variant.stock} left.`);

        const pricing = await getActiveAutomaticDiscountForItem({ product, variant });
        const unitPrice = pricing.unitPrice;
        const lineTotal = roundMoney(unitPrice * item.quantity);
        subtotal = roundMoney(subtotal + lineTotal);
        discountTotal = roundMoney(discountTotal + (pricing.basePrice - unitPrice) * item.quantity);

        orderItems.push({
          product: product._id,
          category: product.category?._id || product.category,
          variant: variant._id,
          name: product.name,
          sku: variant.sku,
          ageGroupLabel: variant.ageGroupLabel,
          image: variant.images?.[0]?.url || product.images?.[0]?.url || '',
          quantity: item.quantity,
          unitPrice,
          lineTotal,
        });
      }

      // Coupon. Claim the usage slot atomically so concurrent checkouts cannot
      // exceed a global usage limit.
      let couponCode = body.couponCode || cart.couponCode || null;
      let couponDiscount = 0;
      let couponDoc = null;
      if (couponCode) {
        const v = await validateCoupon({
          code: couponCode,
          userId: req.user._id,
          items: orderItems.map(i => ({ product: { _id: i.product, category: i.category } })),
          subtotal,
        });
        couponDoc = v.coupon;
        couponDiscount = v.discount;
        couponCode = v.coupon.code;
        const claimed = await Coupon.updateOne(
          {
            _id: couponDoc._id,
            $or: [{ usageLimit: null }, { usedCount: { $lt: couponDoc.usageLimit } }],
          },
          { $inc: { usedCount: 1 } },
          { session }
        );
        if (!claimed.modifiedCount) {
          throw new HttpError(409, 'This coupon has just reached its usage limit. Please review your cart and try again.');
        }
      }

      // Extras are re-resolved from current admin settings; client values are never trusted.
      const settings = await getStoreSettings();
      const extras = resolveExtras(cart, settings);
      const shippingCharge = computeShipping(subtotal);
      const grandTotal = roundMoney(Math.max(0, subtotal - couponDiscount + shippingCharge + extras.giftWrapCharge + extras.customMessageCharge));

      // Reserve stock atomically (decrement). Record movement.
      const orderId = new mongoose.Types.ObjectId();
      for (const item of orderItems) {
        const updated = await ProductVariant.findOneAndUpdate(
          { _id: item.variant, stock: { $gte: item.quantity } },
          { $inc: { stock: -item.quantity } },
          { new: true, session }
        );
        if (!updated) throw new HttpError(409, `Stock changed for ${item.name} (${item.ageGroupLabel}). Please review your cart.`);
        await InventoryMovement.create([{
          product: item.product,
          variant: item.variant,
          sku: item.sku,
          previousQuantity: updated.stock + item.quantity,
          newQuantity: updated.stock,
          delta: -item.quantity,
          reason: 'Stock reserved for order placement (pending payment)',
          type: 'order_reserve',
          actor: req.user._id,
          order: orderId,
          note: 'Auto-reserved at checkout',
        }], { session });
      }

      const orderNumber = makeOrderNumber();
      const paymentNote = env.cashfreeEnabled
        ? 'Cashfree payment session can be created.'
        : 'Online payment is not yet available. Cashfree integration is pending KYC/merchant approval. No live transaction was initiated.';

      const [created] = await Order.create([{
        _id: orderId,
        orderNumber,
        user: req.user._id,
        items: orderItems,
        shippingAddress: body.shippingAddress,
        subtotal,
        discountTotal,
        couponCode,
        couponDiscount,
        shippingCharge,
        giftWrap: extras.giftWrap,
        giftWrapCharge: extras.giftWrapCharge,
        customMessage: extras.customMessage,
        customMessageCharge: extras.customMessageCharge,
        taxTotal: 0,
        grandTotal,
        currency: 'INR',
        paymentStatus: 'pending',
        fulfillmentStatus: 'pending_payment',
        inventoryStatus: 'reserved',
        statusHistory: [{ status: 'pending_payment', note: 'Order placed. Awaiting payment enablement/confirmation.', actor: req.user._id, at: new Date() }],
        paymentMethod: 'cashfree',
        paymentProvider: 'cashfree',
        paymentNote,
        placedAt: new Date(),
      }], { session });
      order = created;

      await Payment.create([{
        order: order._id,
        user: req.user._id,
        provider: 'cashfree',
        amount: grandTotal,
        currency: 'INR',
        status: 'pending',
        idempotencyKey: `order:${order._id}`,
        rawResponse: { message: 'Cashfree live payments disabled pending KYC approval. No transaction initiated.' },
      }], { session });

      if (couponDoc) {
        await CouponRedemption.create([{ coupon: couponDoc._id, user: req.user._id, order: order._id, discountAmount: couponDiscount }], { session });
      }

      // Clear cart (including optional extras)
      cart.items = [];
      cart.couponCode = null;
      cart.giftWrap = false;
      cart.customMessage = '';
      await cart.save({ session });

      // Update product totalSold counters? only on paid/confirmed in real life; but we reserved.
      // We'll increment on confirmed/delivered admin action to avoid counting unpaid. Leave as is.

  };

  const session = await mongoose.startSession();
  try {
    try {
      await session.withTransaction(async () => { await place(session); });
    } catch (txErr) {
      // Fallback for standalone MongoDB (no replica set) in development.
      const msg = String(txErr?.message || '');
      const txUnsupported = msg.includes('Transaction numbers are only allowed') || msg.includes('replica set') || txErr?.code === 20;
      // Never silently downgrade to a non-transactional write in production:
      // it could double-reserve stock or double-count coupon usage.
      if (txUnsupported && env.nodeEnv !== 'production') {
        await place(null);
      } else {
        throw txErr;
      }
    }
  } finally {
    session.endSession();
  }

  await Notification.create({
    type: 'new_order',
    title: 'New order placed',
    message: `Order ${order.orderNumber} placed for ₹${order.grandTotal}.`,
    link: `/admin/orders/${order._id}`,
    meta: { orderId: order._id, orderNumber: order.orderNumber },
  });

  res.status(201).json({
    success: true,
    order,
    payment: {
      provider: 'cashfree',
      enabled: env.cashfreeEnabled,
      status: 'pending',
      message: env.cashfreeEnabled
        ? 'Cashfree is configured but live payment flow should be completed via secure server-side session creation.'
        : 'Online payment is not yet available. Cashfree integration is pending KYC approval. Your order has been created with pending payment status.',
    }
  });
}

export async function getMyOrders(req, res) {
  const orders = await Order.find({ user: req.user._id }).sort({ createdAt: -1 });
  res.json({ success: true, orders });
}

export async function getMyOrderById(req, res) {
  const order = await Order.findOne({ _id: req.params.id, user: req.user._id });
  if (!order) throw new HttpError(404, 'Order not found');
  const payment = await Payment.findOne({ order: order._id }).sort({ createdAt: -1 });
  res.json({ success: true, order, payment });
}
