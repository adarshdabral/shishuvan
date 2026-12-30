import { z } from 'zod';
import mongoose from 'mongoose';
import { randomBytes } from 'crypto';
import { Cart } from '../models/Cart.js';
import { Order } from '../models/Order.js';
import { Payment } from '../models/Payment.js';
import { Product } from '../models/Product.js';
import { ProductVariant } from '../models/ProductVariant.js';
import { Review } from '../models/Review.js';
import { InventoryMovement } from '../models/InventoryMovement.js';
import { Notification } from '../models/Notification.js';
import { ActivityLog } from '../models/ActivityLog.js';
import { Coupon, CouponRedemption } from '../models/Coupon.js';
import { HttpError } from '../utils/httpError.js';
import { withOptionalTransaction } from '../utils/withOptionalTransaction.js';
import { getActiveAutomaticDiscountForItem, validateCoupon } from '../services/discountService.js';
import { getStoreSettings, resolveExtras } from '../services/settingsService.js';
import { notifyCustomer } from '../services/notificationService.js';
import { roundMoney, computeShipping } from '../utils/pricing.js';
import { env } from '../config/env.js';
import {
  createProviderOrder,
  fetchProviderPayment,
  getCashfreeEnvironment,
  isCashfreeConfigured,
  isCashfreeTestMode,
  paymentMatchesOrder,
  roundRupees,
  rupeesToPaise,
  verifySimulatedSignature,
  verifyWebhookSignature,
} from '../services/cashfreeService.js';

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
  pincode: z.string().trim().min(4).max(12).regex(/^[A-Za-z0-9 -]+$/, 'Invalid postal code'),
  country: z.string().trim().min(2).default('India'),
}).superRefine((addr, ctx) => {
  if (addr.country.toLowerCase() === 'india' && !/^\d{6}$/.test(addr.pincode)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['pincode'], message: 'Indian PIN codes must be exactly 6 digits' });
  }
});

function buildPaymentIntent(order, payment) {
  return {
    provider: 'cashfree',
    environment: getCashfreeEnvironment(), // 'sandbox' or 'production'; no secret keys leave the server.
    orderId: payment?.providerOrderId || '',
    paymentSessionId: payment?.rawResponse?.paymentSessionId || '',
    amount: rupeesToPaise(order.grandTotal),
    currency: order.currency || 'INR',
    status: payment?.status || 'pending',
    testMode: isCashfreeTestMode(),
    message: 'Complete your payment to confirm your order.',
  };
}

function cashfreeCustomerDetails(order) {
  const address = order.shippingAddress || {};
  const phone = String(address.phone || '').replace(/\D/g, '').slice(-10) || '9999999999';
  return {
    customer_id: String(order.user || 'guest').slice(0, 45),
    customer_name: String(address.fullName || 'ShishuVan Customer').slice(0, 100),
    customer_email: address.email || 'customer@shishuvanstore.com',
    customer_phone: phone,
  };
}

function cashfreeReturnUrl() {
  if (env.cashfreeReturnUrl) return env.cashfreeReturnUrl;
  const clientOrigin = env.clientUrls?.[0] || env.clientUrl;
  // Cashfree substitutes {order_id} with the provider order ID on redirect.
  return `${clientOrigin.replace(/\/+$/, '')}/checkout?order_id={order_id}`;
}

function cashfreeNotifyUrl() {
  // When unset, Cashfree uses the webhook URL configured in the Merchant Dashboard.
  return env.cashfreeNotifyUrl || '';
}

/** Creates the Cashfree order + payment record after the DB order is committed.
 *  External network calls never run inside a MongoDB transaction. */
async function createPaymentForOrder(order, userId) {
  const providerOrder = await createProviderOrder({
    amountInr: order.grandTotal,
    currency: order.currency || 'INR',
    customerDetails: cashfreeCustomerDetails(order),
    returnUrl: cashfreeReturnUrl(),
    notifyUrl: cashfreeNotifyUrl(),
    orderNote: order.orderNumber,
  });
  const rawResponse = {
    providerOrderId: providerOrder.id,
    cfOrderId: providerOrder.cfOrderId,
    paymentSessionId: providerOrder.paymentSessionId,
    amount: providerOrder.amount,
    currency: providerOrder.currency,
    simulated: Boolean(providerOrder.simulated),
  };
  // Update the placeholder payment created with the order instead of adding a
  // second record, so every order has exactly one active payment intent.
  const payment = await Payment.findOneAndUpdate(
    { order: order._id, providerOrderId: '', status: 'pending' },
    {
      $set: {
        providerOrderId: providerOrder.id,
        amount: order.grandTotal,
        currency: order.currency || 'INR',
        idempotencyKey: `order:${order._id}`,
        rawResponse,
      },
    },
    { new: true, sort: { _id: -1 } },
  ) || await Payment.create({
    order: order._id,
    user: userId,
    provider: 'cashfree',
    providerOrderId: providerOrder.id,
    amount: order.grandTotal,
    currency: order.currency || 'INR',
    status: 'pending',
    idempotencyKey: `order:${order._id}`,
    rawResponse,
  });
  order.providerOrderId = providerOrder.id;
  order.paymentNote = 'Awaiting payment confirmation';
  await order.save();
  return payment;
}

/** Releases stock and coupon usage held by an unpaid order. */
async function releaseOrderReservation(order, actorId, session) {
  if ((order.inventoryStatus || 'reserved') !== 'reserved') return;
  for (const item of order.items) {
    const updated = await ProductVariant.findOneAndUpdate(
      { _id: item.variant },
      { $inc: { stock: item.quantity } },
      { new: true, session }
    );
    if (!updated) throw new HttpError(409, `Could not release stock for ${item.sku}`);
    await InventoryMovement.create([{
      product: item.product, variant: item.variant, sku: item.sku,
      previousQuantity: updated.stock - item.quantity, newQuantity: updated.stock,
      delta: item.quantity,
      reason: `Stock released after payment did not complete (${order.orderNumber})`,
      type: 'order_release', actor: actorId || undefined, order: order._id,
    }], session ? { session } : {});
  }
  if (order.couponCode) {
    const coupon = await Coupon.findOne({ code: order.couponCode }).session(session);
    if (coupon) {
      await Coupon.updateOne(
        { _id: coupon._id, usedCount: { $gt: 0 } },
        { $inc: { usedCount: -1 } },
        { session }
      );
    }
    await CouponRedemption.deleteOne({ order: order._id }, session ? { session } : {});
  }
  order.inventoryStatus = 'released';
}

/** Re-reserves stock and coupon usage when a failed order is retried. */
async function reserveOrderStock(order, userId, session) {
  for (const item of order.items) {
    const updated = await ProductVariant.findOneAndUpdate(
      { _id: item.variant, stock: { $gte: item.quantity } },
      { $inc: { stock: -item.quantity } },
      { new: true, session }
    );
    if (!updated) throw new HttpError(409, `Stock changed for ${item.name} (${item.ageGroupLabel}). Please review available stock.`);
    await InventoryMovement.create([{
      product: item.product, variant: item.variant, sku: item.sku,
      previousQuantity: updated.stock + item.quantity, newQuantity: updated.stock,
      delta: -item.quantity,
      reason: `Stock reserved for payment retry (${order.orderNumber})`,
      type: 'order_reserve', actor: userId, order: order._id,
    }], session ? { session } : {});
  }
  if (order.couponCode) {
    const coupon = await Coupon.findOne({ code: order.couponCode }).session(session);
    if (coupon) {
      const claimed = await Coupon.updateOne(
        { _id: coupon._id, $or: [{ usageLimit: null }, { usedCount: { $lt: coupon.usageLimit } }] },
        { $inc: { usedCount: 1 } },
        { session }
      );
      if (!claimed.modifiedCount) throw new HttpError(409, 'This coupon has reached its usage limit. Please place a new order.');
      await CouponRedemption.create([{
        coupon: coupon._id, user: userId, order: order._id, discountAmount: order.couponDiscount,
      }], { session });
    }
  }
  order.inventoryStatus = 'reserved';
}

/** Idempotent payment confirmation shared by signature verification and webhooks. */
async function confirmOrderPayment(order, payment, { paymentId, rawResponse }, actorId) {
  if (order.paymentStatus === 'paid') return { order, payment, alreadyApplied: true };
  if (order.fulfillmentStatus === 'cancelled') throw new HttpError(409, 'This order was cancelled and cannot be confirmed');

  const updatedPayment = await Payment.findOneAndUpdate(
    { _id: payment._id, status: { $ne: 'paid' } },
    { $set: { status: 'paid', providerPaymentId: paymentId, verifiedAt: new Date(), rawResponse } },
    { new: true }
  );
  const updatedOrder = await Order.findOneAndUpdate(
    { _id: order._id, paymentStatus: 'pending' },
    {
      $set: { paymentStatus: 'paid', fulfillmentStatus: 'confirmed', paymentNote: 'Payment confirmed' },
      $push: { statusHistory: { status: 'confirmed', note: 'Payment verified and confirmed.', actor: actorId || undefined, at: new Date() } },
    },
    { new: true }
  );
  if (!updatedOrder) return { order: await Order.findById(order._id), payment: updatedPayment || payment, alreadyApplied: true };

  await notifyCustomer({
    user: updatedOrder.user,
    type: 'payment_confirmed',
    title: `Payment confirmed for ${updatedOrder.orderNumber}`,
    message: `Your payment for ${updatedOrder.orderNumber} has been confirmed and your order is now being prepared.`,
    link: `/account/orders/${updatedOrder._id}`,
  });
  await Notification.create({
    type: 'order_update',
    title: `Payment confirmed for ${updatedOrder.orderNumber}`,
    message: `Your payment for ${updatedOrder.orderNumber} has been confirmed and your order is now being prepared.`,
    link: `/admin/orders/${updatedOrder._id}`,
    meta: { orderId: updatedOrder._id, orderNumber: updatedOrder.orderNumber },
  });
  return { order: updatedOrder, payment: updatedPayment || payment, alreadyApplied: false };
}

/** Idempotent failure handling: releases held stock/coupon and cancels the order. */
async function failOrderPayment(order, payment, reason, actorId) {
  if (order.paymentStatus !== 'pending') return { order, payment, alreadyApplied: true };
  const safeNote = typeof reason === 'string' && reason.trim()
    ? 'Payment could not be completed.'
    : 'Payment could not be completed.';
  await withOptionalTransaction(async (session) => {
    const o = await Order.findById(order._id).session(session);
    if (!o || o.paymentStatus !== 'pending') return;
    await releaseOrderReservation(o, actorId, session);
    o.paymentStatus = 'failed';
    o.fulfillmentStatus = 'cancelled';
    o.cancelledAt = new Date();
    o.paymentNote = safeNote;
    o.statusHistory.push({ status: 'cancelled', note: safeNote, actor: actorId || undefined, at: new Date() });
    await o.save({ session });
    await Payment.findOneAndUpdate(
      { _id: payment?._id },
      { $set: { status: 'failed', rawResponse: { note: safeNote, at: new Date().toISOString() } } },
      { session }
    );
  });
  await notifyCustomer({
    user: order.user,
    type: 'payment_failed',
    title: `Payment not completed for ${order.orderNumber}`,
    message: 'No amount was captured and your reserved items have been released. You can retry payment from your bag.',
    link: `/account/orders/${order._id}`,
  });
  await ActivityLog.create({
    actor: actorId, action: 'payment_failed', entityType: 'Order', entityId: order._id.toString(),
    summary: `Payment failed for order ${order.orderNumber}. Stock released.`,
  });
  const fresh = await Order.findById(order._id);
  return { order: fresh, payment: await Payment.findById(payment?._id), alreadyApplied: false };
}

function ensurePaymentConfigured() {
  if (!isCashfreeConfigured()) {
    throw new HttpError(503, 'Online payment is temporarily unavailable. Please try again later.');
  }
}

export async function checkout(req, res) {
  const schema = z.object({
    shippingAddress: addressSchema,
    couponCode: z.string().optional().nullable(),
    saveAddress: z.boolean().optional().default(false),
    idempotencyKey: z.string().trim().min(8).max(128).optional(),
  });
  const body = schema.parse(req.body);
  ensurePaymentConfigured();

  // Same idempotency key returns the existing order + active payment intent,
  // never a second order or a second reserved stock/coupon slot.
  if (body.idempotencyKey) {
    const existing = await Order.findOne({ user: req.user._id, idempotencyKey: body.idempotencyKey });
    if (existing) {
      let payment = await Payment.findOne({ order: existing._id }).sort({ _id: -1 });
      if (existing.paymentStatus === 'pending' && (!payment || !payment.providerOrderId)) {
        payment = await createPaymentForOrder(existing, req.user._id);
      }
      return res.status(200).json({ success: true, order: existing, payment: buildPaymentIntent(existing, payment), idempotent: true });
    }
  }

  const cart = await Cart.findOne({ user: req.user._id });
  if (!cart || cart.items.length === 0) throw new HttpError(400, 'Your cart is empty');

  let order;
  const place = async (sessionArg) => {
    const session = sessionArg || undefined;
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
        attributes: variant.attributes || [],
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
      statusHistory: [{ status: 'pending_payment', note: 'Order placed. Awaiting payment confirmation.', actor: req.user._id, at: new Date() }],
      paymentMethod: 'cashfree',
      paymentProvider: 'cashfree',
      idempotencyKey: body.idempotencyKey || null,
      paymentNote: 'Awaiting payment confirmation',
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
      rawResponse: { message: 'Payment session pending creation.' },
    }], { session });

    if (couponDoc) {
      await CouponRedemption.create([{ coupon: couponDoc._id, user: req.user._id, order: order._id, discountAmount: couponDiscount }], { session });
    }

    cart.items = [];
    cart.couponCode = null;
    cart.giftWrap = false;
    cart.customMessage = '';
    await cart.save({ session });
  };

  try {
    try {
      await withOptionalTransaction(place);
    } catch (err) {
      // Concurrent checkout with the same idempotency key lost the unique-index race.
      if (err?.code === 11000 && body.idempotencyKey && String(err?.keyPattern || '').includes('idempotencyKey')) {
        const existing = await Order.findOne({ user: req.user._id, idempotencyKey: body.idempotencyKey });
        if (existing) {
          const payment = await Payment.findOne({ order: existing._id }).sort({ _id: -1 });
          return res.status(200).json({ success: true, order: existing, payment: buildPaymentIntent(existing, payment), idempotent: true });
        }
      }
      throw err;
    }
  } catch (err) {
    if (body.idempotencyKey) {
      const existing = await Order.findOne({ user: req.user._id, idempotencyKey: body.idempotencyKey });
      if (existing) {
        const payment = await Payment.findOne({ order: existing._id }).sort({ _id: -1 });
        return res.status(200).json({ success: true, order: existing, payment: buildPaymentIntent(existing, payment), idempotent: true });
      }
    }
    throw err;
  }

  let payment;
  try {
    payment = await createPaymentForOrder(order, req.user._id);
  } catch {
    // Never leave stock or coupon usage reserved when payment cannot be initiated.
    const pendingPayment = await Payment.findOne({ order: order._id }).sort({ _id: -1 });
    await failOrderPayment(order, pendingPayment, 'Payment could not be started.', req.user._id);
    throw new HttpError(502, 'We could not start your payment. Your items have been released; please try again.');
  }

  await notifyCustomer({
    user: order.user,
    type: 'order_placed',
    title: `Order ${order.orderNumber} placed`,
    message: `We received your order for ₹${order.grandTotal} and reserved your items while payment is confirmed.`,
    link: `/account/orders/${order._id}`,
  });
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
    payment: buildPaymentIntent(order, payment),
  });
}

export async function verifyPayment(req, res) {
  const { orderId, paymentId, signature } = z.object({
    orderId: z.string().min(1),
    paymentId: z.string().min(1),
    signature: z.string().optional().default(''),
  }).parse(req.body);

  const order = mongoose.isValidObjectId(orderId)
    ? await Order.findOne({ _id: orderId, user: req.user._id })
    : await Order.findOne({ providerOrderId: orderId, user: req.user._id });
  if (!order) throw new HttpError(404, 'Order not found');
  const payment = await Payment.findOne({ order: order._id }).sort({ _id: -1 });
  if (!payment?.providerOrderId) throw new HttpError(400, 'Payment session is not ready. Please try again.');

  if (order.paymentStatus === 'paid' && payment.status === 'paid' && payment.providerPaymentId === paymentId) {
    return res.json({ success: true, order, payment, alreadyApplied: true });
  }
  if (order.paymentStatus !== 'pending' || payment.status !== 'pending') {
    throw new HttpError(409, 'This order is no longer awaiting payment.');
  }

  // In live mode the Cashfree API is authoritative: no client-supplied status
  // or signature can confirm a payment. In test mode a deterministic,
  // order-bound callback token stands in for the gateway HMAC.
  if (isCashfreeTestMode() && !verifySimulatedSignature({ orderId: payment.providerOrderId, paymentId, signature })) {
    throw new HttpError(400, 'Payment signature verification failed.');
  }

  let fetched;
  try {
    fetched = await fetchProviderPayment(paymentId, {
      orderId: payment.providerOrderId,
      amountPaise: rupeesToPaise(order.grandTotal),
      currency: order.currency || 'INR',
    });
  } catch {
    throw new HttpError(502, 'We could not confirm your payment right now. Please try again.');
  }
  if (!paymentMatchesOrder(fetched, {
    orderId: payment.providerOrderId,
    amountPaise: rupeesToPaise(order.grandTotal),
    currency: order.currency || 'INR',
  })) {
    throw new HttpError(400, 'Payment details did not match this order.');
  }

  const result = await confirmOrderPayment(
    order, payment, { paymentId, rawResponse: { paymentId, orderId: payment.providerOrderId, ...fetched } }, req.user._id
  );
  res.json({ success: true, ...result });
}

export async function failPayment(req, res) {
  const { orderId, reason } = z.object({
    orderId: z.string().min(1),
    reason: z.string().max(300).optional(),
  }).parse(req.body);
  const order = await Order.findOne({ _id: orderId, user: req.user._id });
  if (!order) throw new HttpError(404, 'Order not found');
  const payment = await Payment.findOne({ order: order._id }).sort({ _id: -1 });
  const result = await failOrderPayment(order, payment, reason, req.user._id);
  res.json({ success: true, ...result });
}

export async function retryPayment(req, res) {
  const { orderId } = z.object({ orderId: z.string().min(1) }).parse(req.body);
  ensurePaymentConfigured();
  const order = await Order.findOne({ _id: orderId, user: req.user._id });
  if (!order) throw new HttpError(404, 'Order not found');
  const payment = await Payment.findOne({ order: order._id }).sort({ _id: -1 });

  if (order.paymentStatus === 'paid') throw new HttpError(409, 'This order is already paid.');
  if (order.paymentStatus === 'pending' && payment?.providerOrderId) {
    return res.json({ success: true, order, payment: buildPaymentIntent(order, payment), idempotent: true });
  }
  if (!['failed', 'pending'].includes(order.paymentStatus)) {
    throw new HttpError(409, 'This order cannot be retried.');
  }

  await withOptionalTransaction(async (session) => {
    const o = await Order.findById(order._id).session(session);
    if (!o || o.paymentStatus === 'paid') throw new HttpError(409, 'This order is already paid.');
    if ((o.inventoryStatus || 'released') !== 'reserved') {
      await reserveOrderStock(o, req.user._id, session);
    }
    o.paymentStatus = 'pending';
    o.fulfillmentStatus = 'pending_payment';
    o.paymentNote = 'Awaiting payment confirmation';
    o.statusHistory.push({ status: 'pending_payment', note: 'Payment retry started.', actor: req.user._id, at: new Date() });
    await o.save({ session });
  });

  let freshOrder = await Order.findById(order._id);
  let newPayment;
  try {
    newPayment = await createPaymentForOrder(freshOrder, req.user._id);
  } catch {
    const pendingPayment = await Payment.findOne({ order: freshOrder._id }).sort({ _id: -1 });
    await failOrderPayment(freshOrder, pendingPayment, 'Payment could not be started.', req.user._id);
    throw new HttpError(502, 'We could not start your payment. Your items have been released; please try again.');
  }
  freshOrder = await Order.findById(order._id);
  res.json({ success: true, order: freshOrder, payment: buildPaymentIntent(freshOrder, newPayment) });
}

/** Signature-verified Cashfree webhook. Mounted on an unauthenticated router with raw body parsing. */
export async function cashfreeWebhook(req, res) {
  const rawBody = req.rawBody || (req.body ? JSON.stringify(req.body) : '');
  const signature = req.get('x-webhook-signature') || '';
  const timestamp = req.get('x-webhook-timestamp') || '';
  if (!verifyWebhookSignature(rawBody, signature, timestamp)) {
    throw new HttpError(401, 'Invalid webhook signature');
  }

  let payload;
  try { payload = JSON.parse(rawBody); } catch { throw new HttpError(400, 'Invalid webhook payload'); }

  const eventName = payload?.type;
  const providerOrderId = payload?.data?.order?.order_id;
  if (!['PAYMENT_SUCCESS_WEBHOOK', 'PAYMENT_FAILED_WEBHOOK', 'PAYMENT_USER_DROPPED_WEBHOOK'].includes(eventName)
    || !providerOrderId) {
    return res.json({ received: true, ignored: 'event_type' });
  }

  const payment = await Payment.findOne({ providerOrderId }).sort({ _id: -1 });
  const order = payment ? await Order.findById(payment.order) : null;
  if (!order) return res.json({ received: true, ignored: 'unknown_order' });

  if (eventName === 'PAYMENT_SUCCESS_WEBHOOK') {
    const orderAmount = payload.data.order.order_amount;
    const currency = payload.data.order.order_currency || payload.data.payment?.payment_currency;
    const matches = Number(orderAmount) === roundRupees(order.grandTotal)
      && String(currency || 'INR').toUpperCase() === (order.currency || 'INR').toUpperCase()
      && String(payload.data.payment?.payment_status || 'SUCCESS').toUpperCase() === 'SUCCESS';
    if (!matches) {
      await Notification.create({
        type: 'payment_review',
        title: `Payment review needed for ${order.orderNumber}`,
        message: 'A payment notification did not match the order amount or currency. Please reconcile manually.',
        link: `/admin/orders/${order._id}`,
        meta: { orderId: order._id, orderNumber: order.orderNumber },
      });
      return res.json({ received: true, ignored: 'amount_mismatch' });
    }
    const cfPaymentId = String(payload.data.payment?.cf_payment_id || '');
    if (!cfPaymentId) return res.json({ received: true, ignored: 'missing_payment_id' });
    if (order.paymentStatus === 'pending') {
      await confirmOrderPayment(order, payment, { paymentId: cfPaymentId, rawResponse: payload.data }, null);
    }
  } else if (order.paymentStatus === 'pending') {
    await failOrderPayment(order, payment, 'Payment could not be completed.', null);
  }

  res.json({ received: true });
}

export async function getMyOrders(req, res) {
  const orders = await Order.find({ user: req.user._id }).sort({ createdAt: -1 });
  res.json({ success: true, orders });
}

export async function cancelMyOrder(req, res) {
  const schema = z.object({ reason: z.string().trim().max(500).optional().default('') });
  const { reason } = schema.parse(req.body || {});
  const order = await Order.findOne({ _id: req.params.id, user: req.user._id });
  if (!order) throw new HttpError(404, 'Order not found');
  const cancellable = ['pending_payment', 'confirmed', 'processing', 'packed'];
  if (!cancellable.includes(order.fulfillmentStatus)) {
    throw new HttpError(400, 'This order can no longer be cancelled online. Please contact support after delivery.');
  }
  await withOptionalTransaction(async (session) => {
    const o = await Order.findById(order._id).session(session);
    if (!o || !cancellable.includes(o.fulfillmentStatus)) throw new HttpError(409, 'Order status changed. Refresh and try again.');
    await releaseOrderReservation(o, req.user._id, session);
    o.fulfillmentStatus = 'cancelled';
    o.cancelledAt = new Date();
    if (o.paymentStatus === 'paid') o.paymentStatus = 'refund_pending';
    o.statusHistory.push({ status: 'cancelled', note: reason || 'Cancelled by customer', actor: req.user._id, at: new Date() });
    await o.save({ session });
  });
  const updated = await Order.findById(order._id);
  await notifyCustomer({
    user: order.user, type: 'order_cancelled',
    title: `Order ${order.orderNumber} cancelled`,
    message: updated.paymentStatus === 'refund_pending'
      ? 'Your order was cancelled. A refund review has been queued for your paid order.'
      : 'Your order was cancelled and any reserved items were released.',
    link: `/account/orders/${order._id}`,
  });
  await Notification.create({ type: 'cancellation', title: `Customer cancelled ${order.orderNumber}`, message: reason || 'Cancelled by customer', link: `/admin/orders/${order._id}` });
  res.json({ success: true, order: updated });
}

export async function requestOrderReturn(req, res) {
  const schema = z.object({ reason: z.string().trim().min(5).max(500) });
  const { reason } = schema.parse(req.body);
  const order = await Order.findOne({ _id: req.params.id, user: req.user._id });
  if (!order) throw new HttpError(404, 'Order not found');
  if (!['shipped', 'out_for_delivery', 'delivered'].includes(order.fulfillmentStatus)) {
    throw new HttpError(400, 'Returns can be requested only after an order is shipped or delivered.');
  }
  if (order.fulfillmentStatus === 'return_requested') throw new HttpError(409, 'A return is already requested for this order');
  order.fulfillmentStatus = 'return_requested';
  order.returnRequestedAt = new Date();
  order.returnReason = reason;
  order.statusHistory.push({ status: 'return_requested', note: reason, actor: req.user._id, at: new Date() });
  await order.save();
  await notifyCustomer({
    user: order.user, type: 'return_requested',
    title: `Return requested for ${order.orderNumber}`,
    message: 'We received your return request. Our team will review it and follow up with next steps.',
    link: `/account/orders/${order._id}`,
  });
  await Notification.create({ type: 'return_request', title: `Return requested: ${order.orderNumber}`, message: reason, link: `/admin/orders/${order._id}` });
  res.json({ success: true, order });
}

export async function getMyOrderById(req, res) {
  // Cashfree's return_url carries the provider order ID; also accept our own order ID.
  const isOwnId = mongoose.isValidObjectId(req.params.id);
  const order = isOwnId
    ? await Order.findOne({ _id: req.params.id, user: req.user._id })
    : await Order.findOne({ 'paymentProvider': 'cashfree', 'providerOrderId': req.params.id, user: req.user._id });
  if (!order) throw new HttpError(404, 'Order not found');
  const { Refund } = await import('../models/Refund.js');
  const [payment, reviews, refunds] = await Promise.all([
    Payment.findOne({ order: order._id }).sort({ _id: -1 }),
    Review.find({ user: req.user._id, product: { $in: (order.items || []).map(i => i.product) } })
      .populate('product', 'name slug')
      .sort({ createdAt: -1 }),
    Refund.find({ order: order._id }).sort({ createdAt: -1 }),
  ]);
  res.json({ success: true, order, payment, reviews, refunds });
}
