'use client';
import { useEffect, useState } from 'react';
import { api } from './api';
import { useAuth } from './auth';
import { notifyCartChange, readGuestCart, subscribeToGuestCart, writeGuestCart } from '@/lib/guestCart.mjs';

export type CartEntry = { productId: string; variantId: string; quantity: number };

// Shared, deduplicated cart snapshot for guest and authenticated shoppers.
// Any cart mutation dispatches GUEST_CART_EVENT via notifyCartChange(), so
// navbar count, product cards, detail pages and cart page stay in sync instantly
// without every card issuing its own /cart request.
let cachedEntries: CartEntry[] = [];
let listeners = new Set<() => void>();
let inFlight: Promise<CartEntry[]> | null = null;

function publish(entries: CartEntry[]) {
  cachedEntries = entries;
  listeners.forEach(listener => listener());
}

export async function refreshCartEntries(user: any): Promise<CartEntry[]> {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    let entries: CartEntry[] = [];
    try {
      if (user) {
        const res = await api('/cart');
        entries = (res.cart?.items || []).map((i: any) => ({
          productId: String(i.product?._id || i.product),
          variantId: String(i.variant?._id || i.variant),
          quantity: Number(i.quantity || 0),
        }));
      } else {
        entries = readGuestCart().map((i: any) => ({
          productId: String(i.productId),
          variantId: String(i.variantId),
          quantity: Number(i.quantity || 0),
        }));
      }
    } catch {
      entries = [];
    }
    publish(entries);
    return entries;
  })().finally(() => { inFlight = null; });
  return inFlight;
}

export function useCartEntries(): CartEntry[] {
  const { user } = useAuth();
  const [entries, setEntries] = useState<CartEntry[]>(cachedEntries);

  useEffect(() => {
    const onChange = () => setEntries([...cachedEntries]);
    listeners.add(onChange);
    refreshCartEntries(user);
    const unsubscribe = subscribeToGuestCart(() => { refreshCartEntries(user); });
    return () => { listeners.delete(onChange); unsubscribe(); };
  }, [user]);

  return entries;
}

export type CartItemContext = {
  productId: string;
  variantId: string;
  product: any;
  variant: any;
};

export async function setCartQuantity(user: any, item: CartItemContext, quantity: number): Promise<void> {
  const stock = Number(item.variant?.stock ?? 20);
  if (quantity > stock && !user) throw new Error(`Only ${stock} unit(s) available for this variant`);
  if (quantity > 20) throw new Error('Maximum quantity per item is 20');
  const target = Math.max(0, quantity);

  if (user) {
    const res = await api('/cart');
    const existing = (res.cart?.items || []).find((i: any) =>
      String(i.variant?._id || i.variant) === String(item.variantId)
    );
    if (target <= 0) {
      if (existing) await api(`/cart/items/${existing._id}`, { method: 'DELETE' });
    } else if (existing) {
      await api(`/cart/items/${existing._id}`, { method: 'PATCH', json: { quantity: target } });
    } else {
      await api('/cart/items', {
        method: 'POST',
        json: { productId: item.productId, variantId: item.variantId, quantity: target },
      });
    }
  } else {
    const current = readGuestCart();
    const found = current.some((entry: any) => String(entry.variantId) === String(item.variantId));
    let next: any[];
    if (target <= 0) {
      next = current.filter((entry: any) => String(entry.variantId) !== String(item.variantId));
    } else if (found) {
      next = current.map((entry: any) => String(entry.variantId) === String(item.variantId)
        ? { ...entry, quantity: target, product: item.product, variant: item.variant }
        : entry);
    } else {
      next = [...current, {
        productId: item.productId,
        variantId: item.variantId,
        quantity: target,
        product: item.product,
        variant: item.variant,
      }];
    }
    writeGuestCart(next);
  }
  notifyCartChange();
}
