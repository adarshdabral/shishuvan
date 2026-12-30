'use client';
import { useState } from 'react';
import Link from 'next/link';
import { formatINR } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useCartEntries, setCartQuantity } from '@/lib/cartSync';
import { useWishlist } from '@/lib/wishlistSync';
import { Icon } from './ui';
import { ProductImage } from './ProductImage';

const FALLBACK_IMG = '/images/ref/prod-muslin.webp';

export function ProductCard({ product, ageGroup = '', badge, onNotify }: {
  product: any; ageGroup?: string; badge?: string; onNotify?: (msg: string) => void;
}) {
  const { user } = useAuth();
  const entries = useCartEntries();
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(false);
  const { ids: wishlistIds, toggle: toggleWishlist } = useWishlist();
  const [error, setError] = useState('');

  const choices: any[] = product.matchingVariants || product.allVariants || product.variants || [];
  const allVariants = choices.length ? choices : (product.displayVariant ? [product.displayVariant] : []);
  const v = allVariants.find((x: any) => x._id === selectedVariantId) || product.displayVariant || allVariants[0];
  const img = product.images?.[0]?.url || FALLBACK_IMG;
  const href = `/product/${product.slug}${ageGroup ? `?ageGroup=${encodeURIComponent(ageGroup)}` : ''}`;
  const price = v ? (v.effectivePrice ?? v.discountedPrice ?? v.price) : null;
  const hasDiscount = v?.discountedPrice != null && v.discountedPrice < v.price;
  const discountPct = hasDiscount ? Math.round(((v.price - v.discountedPrice) / v.price) * 100) : 0;
  const inCartQty = v
    ? (entries.find((e) => e.productId === String(product._id) && e.variantId === String(v._id))?.quantity || 0)
    : 0;

  const cartItem = () => ({
    productId: String(product._id),
    variantId: String(v._id),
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

  const changeQty = async (quantity: number) => {
    if (!v || busy) return;
    setBusy(true); setError('');
    try {
      await setCartQuantity(user, cartItem(), quantity);
      if (quantity > 0) {
        setAdded(true);
        onNotify?.(quantity === 1 ? `${product.name} (${v.ageGroupLabel}) added to your bag` : `Updated ${product.name} in your bag`);
        setTimeout(() => setAdded(false), 1600);
      } else {
        onNotify?.(`${product.name} removed from your bag`);
      }
    } catch (e: any) {
      setError(e.message || 'Could not update your bag');
      setTimeout(() => setError(''), 3500);
    } finally { setBusy(false); }
  };

  return (
    <article className="pcard">
      <div className="pcard-media">
        <Link href={href} aria-label={`View ${product.name}`} className="pcard-img-link">
          <ProductImage className="pcard-product-image" src={img} alt={product.name} loading="lazy" />
        </Link>
        <div className="pcard-tags">
          {badge && <span className="badge badge-ink">{badge}</span>}
          {discountPct > 0 && <span className="badge badge-blush">-{discountPct}%</span>}
          {!badge && discountPct === 0 && product.isFeatured && <span className="badge badge-brand">Featured</span>}
        </div>
        <button type="button" className={`pcard-wish ${wishlistIds.includes(String(product._id)) ? 'active' : ''}`}
          aria-label={wishlistIds.includes(String(product._id)) ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
          aria-pressed={wishlistIds.includes(String(product._id))}
          onClick={async () => {
            try {
              const isNowSaved = await toggleWishlist({ _id: product._id, name: product.name, slug: product.slug, image: img });
              onNotify?.(isNowSaved ? `${product.name} saved to your wishlist ♥` : `${product.name} removed from your wishlist`);
            } catch (e: any) { setError(e.message || 'Could not update wishlist'); }
          }}>
          <Icon name="heart" size={18} fill={wishlistIds.includes(String(product._id))} />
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

        {product.ageGroups?.length > 0 && (
          <div className="pcard-age-groups" aria-label="Global age groups">
            {product.ageGroups.map((label: string) => (
              <span key={label} className="age-tag">{label}</span>
            ))}
          </div>
        )}

        {allVariants.length > 0 && (
          <div className="pcard-ages" aria-label="Available age variants">
            {allVariants.slice(0, 4).map((av: any) => (
              <button key={av._id || av.ageGroupLabel} type="button"
                className={`age-chip ${v?.ageGroupLabel === av.ageGroupLabel ? 'selected' : ''}`}
                onClick={() => setSelectedVariantId(av._id)} title={`${av.sku || ''} · ${formatINR(av.effectivePrice ?? av.discountedPrice ?? av.price)}`}>
                {av.ageGroupLabel}
              </button>
            ))}
            {allVariants.length > 4 && <span className="age-chip">+{allVariants.length - 4}</span>}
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
          {inCartQty > 0 ? (
            <div className="pcard-stepper" aria-label={`Quantity of ${product.name} in bag`}>
              <button type="button" aria-label={`Decrease quantity of ${product.name}`} disabled={busy} onClick={() => changeQty(inCartQty - 1)}><Icon name="minus" size={15} /></button>
              <span aria-live="polite">{inCartQty}</span>
              <button type="button" aria-label={`Increase quantity of ${product.name}`}
                disabled={busy || inCartQty >= 20 || inCartQty >= (v?.stock ?? 0)}
                onClick={() => changeQty(inCartQty + 1)}><Icon name="plus" size={15} /></button>
            </div>
          ) : (
            <button type="button" className={`pcard-add ${added ? 'added' : ''}`}
              disabled={!v || v.stock <= 0 || busy}
              onClick={() => changeQty(1)}
              aria-label={`Add ${product.name} to bag`}>
              {busy ? <span className="spinner" /> : <Icon name="bag" size={18} />}
            </button>
          )}
        </div>
        {error && <p className="pcard-error">{error}</p>}
      </div>

      <style jsx>{`
        .pcard { background: #fff; border: 1px solid var(--line); border-radius: 24px; overflow: hidden; display: flex; flex-direction: column; transition: transform .28s ease, box-shadow .28s ease, border-color .28s ease; }
        .pcard:hover { transform: translateY(-5px); box-shadow: 0 20px 44px rgb(76 29 149 / .13); border-color: rgb(var(--brand-200)); }
        .pcard-media { position: relative; aspect-ratio: 1 / 1; background: rgb(var(--brand-50)); overflow: hidden; }
        .pcard-img-link { display: block; width: 100%; height: 100%; }
        .pcard-media :global(.pcard-product-image) { width: 100%; height: 100%; object-fit: cover; transition: transform .6s cubic-bezier(.2,.8,.2,1); }
        .pcard:hover .pcard-media :global(.pcard-product-image) { transform: scale(1.06); }
        .pcard-tags { position: absolute; top: 12px; left: 12px; display: flex; gap: 6px; flex-wrap: wrap; z-index: 2; }
        .pcard-wish { position: absolute; top: 12px; right: 12px; z-index: 2; width: 38px; height: 38px; min-height: 38px; border-radius: 50%; border: 1px solid rgb(var(--line-rgb) / .8); background: rgb(255 255 255 / .94); color: var(--ink); display: grid; place-items: center; transition: all .2s; }
        .pcard-wish:hover { color: rgb(var(--blush-600)); border-color: rgb(var(--blush-200)); transform: scale(1.08); }
        .pcard-wish.active { color: rgb(var(--blush-500)); background: rgb(var(--blush-50)); }
        .pcard-body { padding: 14px 15px 15px; display: flex; flex-direction: column; gap: 5px; flex: 1; }
        .pcard-meta { font-size: .74rem; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: rgb(var(--brand-700)); display: flex; gap: 6px; }
        .pcard-meta .dot { color: var(--ink3); }
        .pcard :global(.pcard-name) { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; font-size: 1.05rem; font-weight: 700; letter-spacing: -.02em; line-height: 1.3; color: var(--ink); }
        .pcard :global(.pcard-name:hover) { color: rgb(var(--brand-700)); }
        .pcard-sub { font-size: .82rem; color: var(--ink2); line-height: 1.45; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
        .pcard-age-groups { display: flex; flex-wrap: wrap; gap: 5px; }
        .age-tag { font-size: .7rem; font-weight: 700; padding: 4px 9px; border-radius: 99px; background: rgb(var(--blush-50)); color: rgb(var(--brand-700)); border: 1px solid rgb(var(--brand-100)); }
        .pcard-ages { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 4px; }
        .age-chip { font-size: .7rem; font-weight: 600; padding: 4px 9px; border-radius: 99px; background: rgb(var(--brand-50)); color: var(--ink2); border: 1px solid transparent; }
        button.age-chip { cursor: pointer; transition: all .16s; }
        button.age-chip:hover { border-color: rgb(var(--brand-300)); color: rgb(var(--brand-700)); }
        .age-chip.selected { background: rgb(var(--blush-100)); color: rgb(var(--blush-600)); border-color: rgb(var(--blush-200)); }
        .pcard-bottom { margin-top: auto; padding-top: 8px; display: flex; align-items: flex-end; justify-content: space-between; gap: 10px; }
        .pcard-price { font-size: 1.2rem; font-weight: 700; letter-spacing: -.02em; }
        .pcard-price s { font-size: .84rem; font-weight: 500; color: var(--ink3); margin-left: 7px; }
        .pcard-stock { font-size: .73rem; color: var(--mint); display: flex; align-items: center; gap: 5px; margin-top: 2px; font-weight: 600; }
        .pcard-stock i { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
        .pcard-stock.out { color: var(--rose); }
        .pcard-add { width: 42px; height: 42px; min-height: 42px; border-radius: 13px; border: 0; background: var(--ink); color: #fff; display: grid; place-items: center; transition: all .2s; flex: none; }
        .pcard-add:hover:not(:disabled) { background: var(--primary); transform: translateY(-2px); box-shadow: 0 8px 18px rgb(139 92 246 / .3); }
        .pcard-add.added { background: var(--mint); }
        .pcard-stepper { display: inline-flex; align-items: center; gap: 4px; background: var(--ink); color: #fff; border-radius: 13px; padding: 4px; height: 42px; flex: none; }
        .pcard-stepper button { width: 32px; height: 32px; min-height: 32px; border: 0; border-radius: 9px; background: transparent; color: #fff; display: grid; place-items: center; }
        .pcard-stepper button:hover:not(:disabled) { background: rgb(255 255 255 / .18); }
        .pcard-stepper button:disabled { opacity: .45; cursor: not-allowed; }
        .pcard-stepper span { min-width: 22px; text-align: center; font-weight: 700; font-size: .9rem; }
        .pcard-error { font-size: .76rem; color: var(--rose); }
        @media (max-width: 520px) {
          .pcard { border-radius: 16px; }
          .pcard-body { padding: 10px 11px 12px; gap: 5px; }
          .pcard-meta { flex-wrap: wrap; gap: 4px; font-size: .64rem; letter-spacing: .02em; }
          .pcard :global(.pcard-name) { font-size: .9rem; line-height: 1.25; overflow-wrap: anywhere; }
          .pcard-sub { font-size: .72rem; }
          .pcard-age-groups, .pcard-ages { gap: 4px; }
          .age-tag, .age-chip { padding: 3px 7px; font-size: .64rem; }
          .pcard-bottom { gap: 6px; }
          .pcard-price { font-size: 1rem; }
          .pcard-stock { font-size: .65rem; }
          .pcard-add { width: 36px; height: 36px; min-height: 36px; border-radius: 11px; }
          .pcard-stepper { gap: 2px; }
          .pcard-stepper button { width: 27px; }
          .pcard-wish { width: 34px; height: 34px; min-height: 34px; top: 8px; right: 8px; }
        }
      `}</style>
    </article>
  );
}
