export const GUEST_CART_STORAGE_KEY = 'shishuvan_guest_cart';
export const GUEST_CART_EVENT = 'shishuvan:guest-cart-change';

export function mergeGuestCartItems(currentItems, incomingItems) {
  const merged = new Map();
  for (const item of [...currentItems, ...incomingItems]) {
    if (!item?.productId || !item?.variantId) {
      throw new Error('Guest cart item is invalid');
    }
    if (!Number.isInteger(item.quantity) || item.quantity < 1) throw new Error('Guest cart quantity must be a positive whole number');
    if (item.quantity > 20) throw new Error('Maximum quantity per item is 20');

    const existing = merged.get(item.variantId);
    if (existing && existing.productId !== item.productId) {
      throw new Error('A cart variant cannot belong to multiple products');
    }
    const quantity = (existing?.quantity || 0) + item.quantity;
    if (quantity > 20) throw new Error('Maximum quantity per item is 20');
    const stock = Number(item.variant?.stock ?? existing?.variant?.stock);
    if (Number.isFinite(stock) && quantity > stock) {
      throw new Error(`Only ${stock} unit(s) are available in stock`);
    }
    merged.set(item.variantId, { ...(existing || item), ...item, quantity });
  }
  return [...merged.values()];
}

export function readGuestCart() {
  if (typeof window === 'undefined') return [];
  const raw = window.localStorage.getItem(GUEST_CART_STORAGE_KEY);
  if (!raw) return [];
  const items = JSON.parse(raw);
  if (!Array.isArray(items)) throw new Error('Saved guest cart is invalid');
  return items;
}

export function writeGuestCart(items) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(GUEST_CART_STORAGE_KEY, JSON.stringify(items));
  window.dispatchEvent(new Event(GUEST_CART_EVENT));
}

export function addGuestCartItem(item) {
  const items = mergeGuestCartItems(readGuestCart(), [item]);
  writeGuestCart(items);
  return items;
}

export function clearGuestCart() {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(GUEST_CART_STORAGE_KEY);
  window.dispatchEvent(new Event(GUEST_CART_EVENT));
}

export async function mergeGuestCartIntoAccount(api) {
  const items = readGuestCart();
  if (!items.length) return null;
  const result = await api('/cart/merge', {
    method: 'POST',
    json: {
      items: items.map(({ productId, variantId, quantity }) => ({ productId, variantId, quantity })),
    },
  });
  clearGuestCart();
  return result.cart;
}

export function subscribeToGuestCart(callback) {
  if (typeof window === 'undefined') return () => {};
  const onChange = () => callback();
  window.addEventListener(GUEST_CART_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(GUEST_CART_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}
