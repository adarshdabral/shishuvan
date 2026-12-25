export function roundMoney(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function effectiveVariantPrice(variant) {
  if (variant.discountedPrice !== null && variant.discountedPrice !== undefined && variant.discountedPrice < variant.price) {
    return Number(variant.discountedPrice);
  }
  return Number(variant.price);
}

// Single source of truth used by both the cart preview and checkout.
export const FREE_SHIPPING_THRESHOLD = 999;
export const SHIPPING_CHARGE = 49;

export function computeShipping(subtotal) {
  const value = roundMoney(subtotal);
  return value === 0 || value > FREE_SHIPPING_THRESHOLD ? 0 : SHIPPING_CHARGE;
}
