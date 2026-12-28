'use client';
import { useState } from 'react';
import Link from 'next/link';
import { api, formatINR } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { addGuestCartItem } from '@/lib/guestCart.mjs';
import { Icon } from './ui';

const FALLBACK_IMG = 'https://images.unsplash.com/photo-1515488042361-ee00e0ddd4e4?auto=format&fit=crop&w=800&q=80';

export function ProductCard({ product, ageGroup = '', badge, onNotify }: {
  product: any; ageGroup?: string; badge?: string; onNotify?: (msg: string) => void;
}) {
  const { user } = useAuth();
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  const v = product.displayVariant || product.variants?.[0];
  const img = product.images?.[0]?.url || FALLBACK_IMG;
  const href = `/product/${product.slug}${ageGroup ? `?ageGroup=${encodeURIComponent(ageGroup)}` : ''}`;
  const price = v ? (v.effectivePrice ?? v.discountedPrice ?? v.price) : null;
  const hasDiscount = v?.discountedPrice != null && v.discountedPrice < v.price;
  const discountPct = hasDiscount ? Math.round(((v.price - v.discountedPrice) / v.price) * 100) : 0;
  const variants: any[] = product.variants || product.matchingVariants || product.allVariants || [];

  const addToCart = async () => {
    if (!v || v.stock <= 0) return;
    setAdding(true); setError('');
    try {
      if (user) {
        await api('/cart/items', { method: 'POST', json: { productId: product._id, variantId: v._id, quantity: 1 } });
      } else {
        addGuestCartItem({
          productId: product._id,
          variantId: v._id,
          quantity: 1,
          product: { name: product.name, slug: product.slug, image: img },
          variant: {
            sku: v.sku,
            ageGroupLabel: v.ageGroupLabel,
            attributes: v.attributes || [],
            stock: v.stock,
            price: v.price,
            discountedPrice: v.discountedPrice,
          },
        });
      }
      setAdded(true);
      onNotify?.(`${product.name} (${v.ageGroupLabel}) added to your bag`);
      setTimeout(() => setAdded(false), 2200);
    } catch (e: any) {
      setError(e.message || 'Could not add to bag');
      setTimeout(() => setError(''), 3000);
    } finally { setAdding(false); }
  };

  return (
    <article className="pcard">
      <div className="pcard-media">
        <Link href={href} aria-label={`View ${product.name}`} className="pcard-img-link">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={img} alt={product.name} loading="lazy" />
        </Link>
        <div className="pcard-tags">
          {badge && <span className="badge badge-ink">{badge}</span>}
          {discountPct > 0 && <span className="badge badge-blush">-{discountPct}%</span>}
          {!badge && discountPct === 0 && product.isFeatured && <span className="badge badge-brand">Featured</span>}
        </div>
        <button type="button" className={`pcard-wish ${saved ? 'active' : ''}`}
          aria-label={saved ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
          aria-pressed={saved}
          onClick={() => { setSaved(s => !s); onNotify?.(saved ? 'Removed from your saved list' : `${product.name} saved ♥`); }}>
          <Icon name="heart" size={18} fill={saved} />
        </button>
      </div>

      <div className="pcard-body">
        <div className="pcard-meta">
          <span>{product.category?.name || 'Babycare'}</span>
          <span className="dot">·</span>
          <span style={{ textTransform: 'capitalize' }}>{product.gender || 'unisex'}</span>
        </div>
        <Link href={href} className="pcard-name">{product.name}</Link>
        {product.shortDescription && <p className="pcard-sub">{product.shortDescription}</p>}

        {variants.length > 0 && (
          <div className="pcard-ages" aria-label="Available age variants">
            {variants.slice(0, 4).map((av: any) => (
              <span key={av._id || av.ageGroupLabel}
                className={`age-chip ${v?.ageGroupLabel === av.ageGroupLabel ? 'selected' : ''}`}>
                {av.ageGroupLabel}
              </span>
            ))}
            {variants.length > 4 && <span className="age-chip">+{variants.length - 4}</span>}
          </div>
        )}

        <div className="pcard-bottom">
          <div>
            <div className="pcard-price">
              {price != null ? formatINR(price) : 'View options'}
              {hasDiscount && <s>{formatINR(v.price)}</s>}
            </div>
            {v && (
              <div className={`pcard-stock ${v.stock > 0 ? '' : 'out'}`}>
                <i /> {v.stock > 0 ? `${v.stock} in stock` : 'Out of stock'}
              </div>
            )}
          </div>
          <button type="button" className={`pcard-add ${added ? 'added' : ''}`}
            disabled={!v || v.stock <= 0 || adding}
            onClick={addToCart}
            aria-label={`Add ${product.name} to bag`}>
            {added ? <Icon name="check" size={18} /> : adding ? <span className="spinner" /> : <Icon name="bag" size={18} />}
          </button>
        </div>
        {error && <p className="pcard-error">{error}</p>}
      </div>

      <style jsx>{`
        .pcard { background: #fff; border: 1px solid var(--line); border-radius: 24px; overflow: hidden; display: flex; flex-direction: column; transition: transform .28s ease, box-shadow .28s ease, border-color .28s ease; }
        .pcard:hover { transform: translateY(-5px); box-shadow: 0 20px 44px rgb(76 29 149 / .13); border-color: rgb(var(--brand-200)); }
        .pcard-media { position: relative; aspect-ratio: 4 / 4.6; background: rgb(var(--brand-50)); overflow: hidden; }
        .pcard-img-link { display: block; width: 100%; height: 100%; }
        .pcard-media img { width: 100%; height: 100%; object-fit: cover; transition: transform .6s cubic-bezier(.2,.8,.2,1); }
        .pcard:hover .pcard-media img { transform: scale(1.06); }
        .pcard-tags { position: absolute; top: 12px; left: 12px; display: flex; gap: 6px; flex-wrap: wrap; z-index: 2; }
        .pcard-wish { position: absolute; top: 12px; right: 12px; z-index: 2; width: 38px; height: 38px; min-height: 38px; border-radius: 50%; border: 1px solid rgb(var(--line-rgb) / .8); background: rgb(255 255 255 / .94); color: var(--ink); display: grid; place-items: center; transition: all .2s; }
        .pcard-wish:hover { color: rgb(var(--blush-600)); border-color: rgb(var(--blush-200)); transform: scale(1.08); }
        .pcard-wish.active { color: rgb(var(--blush-500)); background: rgb(var(--blush-50)); }
        .pcard-body { padding: 16px 18px 18px; display: flex; flex-direction: column; gap: 6px; flex: 1; }
        .pcard-meta { font-size: .74rem; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: rgb(var(--brand-700)); display: flex; gap: 6px; }
        .pcard-meta .dot { color: var(--ink3); }
        .pcard-name { font-size: 1.05rem; font-weight: 700; letter-spacing: -.02em; line-height: 1.3; color: var(--ink); }
        .pcard-name:hover { color: rgb(var(--brand-700)); }
        .pcard-sub { font-size: .82rem; color: var(--ink2); line-height: 1.45; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
        .pcard-ages { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 4px; }
        .age-chip { font-size: .7rem; font-weight: 600; padding: 4px 9px; border-radius: 99px; background: rgb(var(--brand-50)); color: var(--ink2); border: 1px solid transparent; }
        .age-chip.selected { background: rgb(var(--blush-100)); color: rgb(var(--blush-600)); border-color: rgb(var(--blush-200)); }
        .pcard-bottom { margin-top: auto; padding-top: 12px; display: flex; align-items: flex-end; justify-content: space-between; gap: 10px; }
        .pcard-price { font-size: 1.2rem; font-weight: 700; letter-spacing: -.02em; }
        .pcard-price s { font-size: .84rem; font-weight: 500; color: var(--ink3); margin-left: 7px; }
        .pcard-stock { font-size: .73rem; color: var(--mint); display: flex; align-items: center; gap: 5px; margin-top: 2px; font-weight: 600; }
        .pcard-stock i { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
        .pcard-stock.out { color: var(--rose); }
        .pcard-add { width: 42px; height: 42px; min-height: 42px; border-radius: 13px; border: 0; background: var(--ink); color: #fff; display: grid; place-items: center; transition: all .2s; flex: none; }
        .pcard-add:hover:not(:disabled) { background: var(--primary); transform: translateY(-2px); box-shadow: 0 8px 18px rgb(139 92 246 / .3); }
        .pcard-add.added { background: var(--mint); }
        .pcard-error { font-size: .76rem; color: var(--rose); }
      `}</style>
    </article>
  );
}
