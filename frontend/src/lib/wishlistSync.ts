'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { useAuth } from './auth';

export type SavedItem = { productId: string; name?: string; slug?: string; image?: string };
const KEY = 'shishuvan_guest_wishlist';
const EVENT = 'shishuvan:wishlist-change';

function readGuest(): SavedItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const items = JSON.parse(window.localStorage.getItem(KEY) || '[]');
    return Array.isArray(items) ? items : [];
  } catch { return []; }
}
function writeGuest(items: SavedItem[]) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(KEY, JSON.stringify(items));
  window.dispatchEvent(new Event(EVENT));
}
async function mergeOnLogin() {
  const guest = readGuest();
  if (!guest.length) return;
  for (const item of guest) {
    await api('/profile/wishlist', { method: 'POST', json: { productId: item.productId } }).catch(() => {});
  }
  writeGuest([]);
}

export function useWishlist() {
  const { user } = useAuth();
  const [items, setItems] = useState<SavedItem[]>([]);
  const [ids, setIds] = useState<string[]>([]);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        if (user) {
          await mergeOnLogin();
          const res = await api('/profile/wishlist');
          const list = (res.items || []).map((i: any) => ({
            productId: String(i.product?._id || i.product),
            name: i.product?.name,
            slug: i.product?.slug,
            image: i.product?.images?.[0]?.url || '',
          })) as SavedItem[];
          if (alive) { setItems(list); setIds(list.map(i => i.productId)); }
        } else {
          const list = readGuest();
          if (alive) { setItems(list); setIds(list.map(i => i.productId)); }
        }
      } catch { if (alive) { setItems([]); setIds([]); } }
    };
    load();
    const handler = () => { load(); };
    window.addEventListener(EVENT, handler);
    window.addEventListener('storage', handler);
    return () => {
      alive = false;
      window.removeEventListener(EVENT, handler);
      window.removeEventListener('storage', handler);
    };
  }, [user]);

  const toggle = useCallback(async (product: { _id: string; name?: string; slug?: string; image?: string }) => {
    const productId = String(product._id);
    const exists = ids.includes(productId);
    if (user) {
      const res = exists
        ? await api(`/profile/wishlist/${productId}`, { method: 'DELETE' })
        : await api('/profile/wishlist', { method: 'POST', json: { productId } });
      const list = (res.items || []).map((i: any) => ({
        productId: String(i.product?._id || i.product), name: i.product?.name, slug: i.product?.slug,
        image: i.product?.images?.[0]?.url || '',
      })) as SavedItem[];
      setItems(list); setIds(list.map(i => i.productId));
    } else {
      const current = readGuest();
      const next = exists
        ? current.filter(i => i.productId !== productId)
        : [...current, { productId, name: product.name, slug: product.slug, image: product.image }];
      writeGuest(next);
      setItems(next); setIds(next.map(i => i.productId));
    }
    return !exists;
  }, [ids, user]);

  return { items, ids, toggle };
}
