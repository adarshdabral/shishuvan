import { z } from 'zod';
import { Cart } from '../models/Cart.js';
import { Product } from '../models/Product.js';
import { ProductVariant } from '../models/ProductVariant.js';
import { HttpError } from '../utils/httpError.js';
import { getActiveAutomaticDiscountForItem, validateCoupon, getCouponNudge } from '../services/discountService.js';
import { getStoreSettings, resolveExtras } from '../services/settingsService.js';
import { roundMoney, computeShipping } from '../utils/pricing.js';

const EMPTY_CART = {
  items: [],
  subtotal: 0,
  discountTotal: 0,
  couponDiscount: 0,
  shippingCharge: 0,
  giftWrap: false,
  giftWrapCharge: 0,
  customMessage: '',
  customMessageCharge: 0,
  grandTotal: 0,
  couponCode: null,
  couponNudge: null,
};

async function buildCartResponse(cart, userId) {
  if (!cart) return { ...EMPTY_CART };

  const detailedItems = (await Promise.all(cart.items.map(async (item) => {
    const [product, variant] = await Promise.all([
      Product.findById(item.product).populate('category'),
      ProductVariant.findById(item.variant),
    ]);
    if (!product || !variant || !product.isActive || product.isArchived || !variant.isActive) return null;
    if (String(variant.product) !== String(product._id)) return null;
    const pricing = await getActiveAutomaticDiscountForItem({ product, variant });
    const unitPrice = pricing.unitPrice;
    const image = variant.images?.[0]?.url || product.images?.[0]?.url || '';
    return {
      _id: item._id,
      product: {
        _id: product._id,
        name: product.name,
        slug: product.slug,
        image,
        category: product.category?._id || product.category,
        categoryName: product.category?.name,
      },
      variant: {
        _id: variant._id,
        sku: variant.sku,
        ageGroupLabel: variant.ageGroupLabel,
        minAgeMonths: variant.minAgeMonths,
        maxAgeMonths: variant.maxAgeMonths,
        attributes: variant.attributes || [],
        price: variant.price,
        discountedPrice: variant.discountedPrice,
        stock: variant.stock,
      },
      quantity: item.quantity,
      unitPrice,
      basePrice: pricing.basePrice,
      lineTotal: roundMoney(unitPrice * item.quantity),
      inStock: variant.stock >= item.quantity,
      availableStock: variant.stock,
    };
  }))).filter(Boolean);

  const subtotal = roundMoney(detailedItems.reduce((s, i) => s + i.lineTotal, 0));
  let couponDiscount = 0;
  let couponCode = cart.couponCode || null;
  if (couponCode) {
    try {
      const v = await validateCoupon({
        code: couponCode,
        userId,
        items: detailedItems.map((i) => ({ product: i.product })),
        subtotal,
      });
      couponDiscount = v?.discount || 0;
    } catch {
      couponCode = null; // no longer valid; drop from the response
    }
  }

  const settings = await getStoreSettings();
  const extras = resolveExtras(cart, settings);
  const shippingCharge = computeShipping(subtotal);
  const grandTotal = roundMoney(Math.max(0, subtotal - couponDiscount + shippingCharge + extras.giftWrapCharge + extras.customMessageCharge));
  const discountTotal = roundMoney(detailedItems.reduce((s, i) => s + (i.basePrice - i.unitPrice) * i.quantity, 0));
  const couponNudge = couponCode ? null : await getCouponNudge(subtotal, detailedItems, userId);

  return {
    items: detailedItems,
    subtotal,
    discountTotal,
    couponDiscount,
    shippingCharge,
    ...extras,
    grandTotal,
    couponCode,
    couponNudge,
  };
}

// Public, read-only pricing preview for guest carts. Uses the exact same
// buildCartResponse() calculation as authenticated carts so guest and account
// totals never diverge (shipping, automatic discounts, coupons, extras).
export async function quoteCart(req, res) {
  const schema = z.object({
    items: z.array(z.object({
      productId: z.string().regex(/^[a-f\d]{24}$/i),
      variantId: z.string().regex(/^[a-f\d]{24}$/i),
      quantity: z.number().int().min(1).max(20),
    })).max(100).default([]),
    couponCode: z.string().max(40).optional().nullable(),
    giftWrap: z.boolean().optional(),
    customMessage: z.string().max(500).optional(),
  });
  const data = schema.parse(req.body);
  const quantities = new Map();
  for (const item of data.items) {
    const key = String(item.variantId);
    const prev = quantities.get(key);
    if (prev && prev.productId !== String(item.productId)) throw new HttpError(400, 'A cart variant is associated with more than one product');
    const quantity = (prev?.quantity || 0) + item.quantity;
    if (quantity > 20) throw new HttpError(400, 'Maximum quantity per item is 20');
    quantities.set(key, { productId: String(item.productId), quantity });
  }
  for (const [variantId, line] of quantities) {
    const [product, variant] = await Promise.all([
      Product.findById(line.productId),
      ProductVariant.findById(variantId),
    ]);
    if (!product || !product.isActive || product.isArchived) throw new HttpError(404, 'A cart product is no longer available');
    if (!variant || !variant.isActive || String(variant.product) !== String(product._id)) throw new HttpError(404, 'A cart variant is no longer available');
    if (variant.stock < line.quantity) throw new HttpError(400, `Only ${variant.stock} unit(s) available for this variant`);
  }
  const settings = await getStoreSettings();
  if (data.customMessage && data.customMessage.trim().length > settings.customMessage.maxLength) {
    throw new HttpError(400, `Custom message must be ${settings.customMessage.maxLength} characters or fewer`);
  }
  const pseudoCart = {
    items: [...quantities].map(([variantId, line]) => ({ product: line.productId, variant: variantId, quantity: line.quantity })),
    couponCode: data.couponCode || null,
    giftWrap: !!data.giftWrap,
    customMessage: data.customMessage || '',
  };
  res.json({ success: true, cart: await buildCartResponse(pseudoCart, null) });
}

export async function getCart(req, res) {
  const cart = await Cart.findOne({ user: req.user._id });
  res.json({ success: true, cart: await buildCartResponse(cart, req.user._id) });
}

export async function addToCart(req, res) {
  const schema = z.object({
    productId: z.string().min(1),
    variantId: z.string().min(1),
    quantity: z.number().int().min(1).max(20).default(1),
  });
  const { productId, variantId, quantity } = schema.parse(req.body);
  const [product, variant] = await Promise.all([
    Product.findById(productId),
    ProductVariant.findById(variantId),
  ]);
  if (!product || !product.isActive || product.isArchived) throw new HttpError(404, 'Product not found');
  if (!variant || !variant.isActive) throw new HttpError(404, 'Product variant not found');
  if (String(variant.product) !== String(product._id)) throw new HttpError(400, 'Variant does not belong to this product');
  if (variant.stock < quantity) throw new HttpError(400, `Only ${variant.stock} unit(s) available for this variant`);

  let cart = await Cart.findOne({ user: req.user._id });
  if (!cart) cart = await Cart.create({ user: req.user._id, items: [] });

  const existing = cart.items.find((i) => String(i.variant) === String(variant._id));
  if (existing) {
    const newQty = existing.quantity + quantity;
    if (newQty > 20) throw new HttpError(400, 'Maximum quantity per item is 20');
    if (variant.stock < newQty) throw new HttpError(400, `Only ${variant.stock} unit(s) available for this variant`);
    existing.quantity = newQty;
    existing.priceSnapshot = variant.discountedPrice ?? variant.price;
  } else {
    cart.items.push({
      product: product._id,
      variant: variant._id,
      quantity,
      priceSnapshot: variant.discountedPrice ?? variant.price,
      nameSnapshot: product.name,
      ageGroupSnapshot: variant.ageGroupLabel,
      imageSnapshot: variant.images?.[0]?.url || product.images?.[0]?.url || '',
    });
  }
  await cart.save();
  res.json({ success: true, cart: await buildCartResponse(cart, req.user._id), message: 'Added to cart' });
}

export async function mergeGuestCart(req, res) {
  const schema = z.object({
    items: z.array(z.object({
      productId: z.string().regex(/^[a-f\d]{24}$/i),
      variantId: z.string().regex(/^[a-f\d]{24}$/i),
      quantity: z.number().int().min(1).max(20),
    })).max(100),
  });
  const { items } = schema.parse(req.body);

  const quantitiesByVariant = new Map();
  for (const guestItem of items) {
    const previous = quantitiesByVariant.get(guestItem.variantId);
    if (previous && previous.productId !== guestItem.productId) {
      throw new HttpError(400, 'A cart variant is associated with more than one product');
    }
    quantitiesByVariant.set(guestItem.variantId, {
      productId: guestItem.productId,
      quantity: (previous?.quantity || 0) + guestItem.quantity,
    });
  }

  const guestLines = await Promise.all([...quantitiesByVariant].map(async ([variantId, line]) => {
    const [product, variant] = await Promise.all([
      Product.findById(line.productId),
      ProductVariant.findById(variantId),
    ]);
    if (!product || !product.isActive) throw new HttpError(404, 'A guest cart product is no longer available');
    if (!variant || !variant.isActive || String(variant.product) !== String(product._id)) {
      throw new HttpError(404, 'A guest cart variant is no longer available');
    }
    return { product, variant, quantity: line.quantity };
  }));

  let cart = await Cart.findOne({ user: req.user._id });
  if (!cart) cart = new Cart({ user: req.user._id, items: [] });

  const additions = guestLines.map(({ product, variant, quantity }) => {
    const existing = cart.items.find((item) => String(item.variant) === String(variant._id));
    const mergedQuantity = quantity + (existing?.quantity || 0);
    if (mergedQuantity > 20) throw new HttpError(400, 'Maximum quantity per item is 20');
    if (variant.stock < mergedQuantity) {
      throw new HttpError(400, `Only ${variant.stock} unit(s) available for this variant`);
    }
    return { product, variant, quantity: mergedQuantity, existing };
  });

  for (const { product, variant, quantity, existing } of additions) {
    if (existing) {
      existing.quantity = quantity;
      existing.priceSnapshot = variant.discountedPrice ?? variant.price;
    } else {
      cart.items.push({
        product: product._id,
        variant: variant._id,
        quantity,
        priceSnapshot: variant.discountedPrice ?? variant.price,
        nameSnapshot: product.name,
        ageGroupSnapshot: variant.ageGroupLabel,
        imageSnapshot: variant.images?.[0]?.url || product.images?.[0]?.url || '',
      });
    }
  }

  await cart.save();
  res.json({ success: true, cart: await buildCartResponse(cart, req.user._id) });
}

export async function updateCartItem(req, res) {
  const schema = z.object({ quantity: z.number().int().min(1).max(20) });
  const { quantity } = schema.parse(req.body);
  const cart = await Cart.findOne({ user: req.user._id });
  if (!cart) throw new HttpError(404, 'Cart not found');
  const item = cart.items.id(req.params.itemId);
  if (!item) throw new HttpError(404, 'Cart item not found');
  const variant = await ProductVariant.findById(item.variant);
  if (!variant || !variant.isActive) throw new HttpError(400, 'This variant is no longer available');
  if (variant.stock < quantity) throw new HttpError(400, `Only ${variant.stock} unit(s) available for this variant`);
  item.quantity = quantity;
  item.priceSnapshot = variant.discountedPrice ?? variant.price;
  await cart.save();
  res.json({ success: true, cart: await buildCartResponse(cart, req.user._id) });
}

export async function removeCartItem(req, res) {
  const cart = await Cart.findOne({ user: req.user._id });
  if (!cart) throw new HttpError(404, 'Cart not found');
  const item = cart.items.id(req.params.itemId);
  if (!item) throw new HttpError(404, 'Cart item not found');
  item.deleteOne();
  await cart.save();
  res.json({ success: true, cart: await buildCartResponse(cart, req.user._id) });
}

export async function clearCart(req, res) {
  const cart = await Cart.findOne({ user: req.user._id });
  if (cart) {
    cart.items = [];
    cart.couponCode = null;
    cart.giftWrap = false;
    cart.customMessage = '';
    await cart.save();
  }
  res.json({ success: true, cart: { ...EMPTY_CART } });
}

export async function updateExtras(req, res) {
  const schema = z.object({
    giftWrap: z.boolean().optional(),
    customMessage: z.string().max(500).optional().default(''),
  });
  const body = schema.parse(req.body);
  const settings = await getStoreSettings();
  if (body.customMessage && body.customMessage.trim().length > settings.customMessage.maxLength) {
    throw new HttpError(400, `Custom message must be ${settings.customMessage.maxLength} characters or fewer`);
  }
  let cart = await Cart.findOne({ user: req.user._id });
  if (!cart) cart = await Cart.create({ user: req.user._id, items: [] });
  if (body.giftWrap !== undefined) cart.giftWrap = body.giftWrap;
  cart.customMessage = body.customMessage || '';
  await cart.save();
  res.json({ success: true, cart: await buildCartResponse(cart, req.user._id) });
}

export async function applyCoupon(req, res) {
  const schema = z.object({ code: z.string().min(1).max(40) });
  const { code } = schema.parse(req.body);
  const cart = await Cart.findOne({ user: req.user._id });
  if (!cart || cart.items.length === 0) throw new HttpError(400, 'Your cart is empty');
  const data = await buildCartResponse(cart, req.user._id);
  // Validate against the item subtotal, excluding any coupon already applied.
  const v = await validateCoupon({ code, userId: req.user._id, items: data.items, subtotal: data.subtotal });
  cart.couponCode = v.coupon.code;
  await cart.save();
  res.json({ success: true, cart: await buildCartResponse(cart, req.user._id), message: `Coupon ${v.coupon.code} applied` });
}

export async function removeCoupon(req, res) {
  const cart = await Cart.findOne({ user: req.user._id });
  if (cart) { cart.couponCode = null; await cart.save(); }
  res.json({ success: true, cart: await buildCartResponse(cart, req.user._id) });
}
