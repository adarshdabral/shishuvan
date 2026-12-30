import { Discount } from '../models/Discount.js';
import { Coupon, CouponRedemption } from '../models/Coupon.js';
import { roundMoney, effectiveVariantPrice } from '../utils/pricing.js';
import { HttpError } from '../utils/httpError.js';

function isWithinWindow(startsAt, endsAt, now = new Date()) {
  if (startsAt && now < new Date(startsAt)) return false;
  if (endsAt && now > new Date(endsAt)) return false;
  return true;
}

// Active discounts are read for every cart line. Cache briefly; admin writes
// call invalidateDiscountCache() so changes are visible immediately.
const CACHE_TTL_MS = 30_000;
let discountCache = null;
let discountCachedAt = 0;

export function invalidateDiscountCache() {
  discountCache = null;
  discountCachedAt = 0;
}

async function getActiveDiscounts() {
  if (discountCache && Date.now() - discountCachedAt < CACHE_TTL_MS) return discountCache;
  discountCache = await Discount.find({ isActive: true }).lean();
  discountCachedAt = Date.now();
  return discountCache;
}

export async function getActiveAutomaticDiscountForItem({ product, variant }) {
  const now = new Date();
  const discounts = await getActiveDiscounts();
  const candidates = discounts.filter((d) => {
    if (!isWithinWindow(d.startsAt, d.endsAt, now)) return false;
    const productMatch = !d.applicableProducts?.length || d.applicableProducts.some((id) => String(id) === String(product._id));
    const categoryMatch = !d.applicableCategories?.length || d.applicableCategories.some((id) => String(id) === String(product.category?._id || product.category));
    const ageMatch = !d.applicableAgeGroups?.length || d.applicableAgeGroups.includes(variant.ageGroupLabel);
    // If any applicability list is set, require a match on that dimension; otherwise it is global.
    const hasScope = d.applicableProducts?.length || d.applicableCategories?.length || d.applicableAgeGroups?.length;
    return hasScope ? (productMatch && categoryMatch && ageMatch) : true;
  });

  // Base automatic discount is variant.discountedPrice (product-level variant discount).
  const basePrice = Number(variant.price);
  let bestPrice = effectiveVariantPrice(variant);
  let bestDiscountName = bestPrice < basePrice ? 'Variant discount' : null;

  for (const d of candidates) {
    let candidatePrice = basePrice;
    if (d.type === 'percentage') {
      candidatePrice = basePrice * (1 - d.value / 100);
      if (d.maxDiscountAmount != null) {
        candidatePrice = basePrice - Math.min(basePrice * (d.value / 100), d.maxDiscountAmount);
      }
    } else {
      candidatePrice = basePrice - d.value;
    }
    candidatePrice = Math.max(0, roundMoney(candidatePrice));
    if (candidatePrice < bestPrice) {
      bestPrice = candidatePrice;
      bestDiscountName = d.name;
    }
  }

  return { unitPrice: bestPrice, basePrice, discountPerUnit: roundMoney(basePrice - bestPrice), discountName: bestDiscountName };
}

export async function validateCoupon({ code, userId, items, subtotal }) {
  if (!code) return null;
  const coupon = await Coupon.findOne({ code: String(code).toUpperCase().trim() });
  if (!coupon || !coupon.isActive) throw new HttpError(400, 'Invalid coupon code');
  const now = new Date();
  if (!isWithinWindow(coupon.startsAt, coupon.endsAt, now)) throw new HttpError(400, 'This coupon is not currently active');

  const minOrderValue = roundMoney(coupon.minOrderValue || 0);
  if (minOrderValue > subtotal) {
    const shortfall = roundMoney(minOrderValue - subtotal);
    throw new HttpError(400, `Add ${shortfall} more to unlock ${coupon.code}`, {
      code: 'MIN_ORDER_VALUE',
      couponCode: coupon.code,
      minOrderValue,
      subtotal: roundMoney(subtotal),
      shortfall,
      description: coupon.description || '',
    });
  }
  if (coupon.usageLimit != null && coupon.usedCount >= coupon.usageLimit) {
    throw new HttpError(400, 'This coupon has reached its usage limit');
  }
  if (coupon.perCustomerLimit != null) {
    const redemptions = await CouponRedemption.countDocuments({ coupon: coupon._id, user: userId });
    if (redemptions >= coupon.perCustomerLimit) {
      throw new HttpError(400, 'You have already used this coupon the maximum number of times');
    }
  }

  // Applicability: if scoped to products/categories, at least one cart item must match.
  if (coupon.applicableProducts?.length || coupon.applicableCategories?.length) {
    const matches = items.some((item) => {
      const p = item.product;
      const productMatch = coupon.applicableProducts?.some((id) => String(id) === String(p._id || p));
      const categoryMatch = coupon.applicableCategories?.some((id) => String(id) === String(p.category?._id || p.category));
      return productMatch || categoryMatch;
    });
    if (!matches) throw new HttpError(400, 'This coupon does not apply to the items in your cart');
  }

  let discount = 0;
  if (coupon.type === 'percentage') {
    discount = subtotal * (coupon.value / 100);
    if (coupon.maxDiscountAmount != null) discount = Math.min(discount, coupon.maxDiscountAmount);
  } else {
    discount = coupon.value;
  }
  discount = roundMoney(Math.min(discount, subtotal));
  return { coupon, discount };
}

// Cheapest active coupon the customer has not unlocked yet. Used by the
// storefront to remind them how much more to add before checkout.
export async function getCouponNudge(subtotal, items = [], userId = null) {
  const now = new Date();
  const coupons = await Coupon.find({
    isActive: true,
    minOrderValue: { $gt: roundMoney(subtotal) },
  }).sort({ minOrderValue: 1 }).limit(20).lean();

  let candidate = null;
  for (const c of coupons) {
    if (!isWithinWindow(c.startsAt, c.endsAt, now)) continue;
    if (c.usageLimit != null && c.usedCount >= c.usageLimit) continue;
    if (items.length && (c.applicableProducts?.length || c.applicableCategories?.length)) {
      const matches = items.some((item) => {
        const p = item.product;
        return c.applicableProducts?.some((id) => String(id) === String(p?._id || p))
          || c.applicableCategories?.some((id) => String(id) === String(p?.category?._id || p?.category));
      });
      if (!matches) continue;
    }
    if (c.perCustomerLimit != null && userId
      && await CouponRedemption.countDocuments({ coupon: c._id, user: userId }) >= c.perCustomerLimit) continue;
    candidate = c;
    break;
  }
  if (!candidate) return null;
  const minOrderValue = roundMoney(candidate.minOrderValue);
  return {
    code: candidate.code,
    description: candidate.description || '',
    minOrderValue,
    subtotal: roundMoney(subtotal),
    shortfall: roundMoney(minOrderValue - subtotal),
  };
}
