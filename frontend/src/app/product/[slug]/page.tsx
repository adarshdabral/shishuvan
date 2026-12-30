'use client';
import { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { api, formatINR } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { setCartQuantity, useCartEntries } from '@/lib/cartSync';
import { ProductCard } from '@/components/ProductCard';
import { ProductImage } from '@/components/ProductImage';
import { EmptyState, Icon, LoadingState, StarRow, Toast } from '@/components/ui';

export default function ProductPage() {
  return <ProductInner />;
}

function ProductInner() {
  const { user } = useAuth();
  const entries = useCartEntries();
  const params = useParams<{ slug: string }>();
  const search = useSearchParams();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [activeImage, setActiveImage] = useState(0);
  const [unavailableImageSrc, setUnavailableImageSrc] = useState<string | null>(null);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const [qty, setQty] = useState(1);
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState('');
  const [err, setErr] = useState('');
  const [tab, setTab] = useState<'details' | 'specs'>('details');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewMsg, setReviewMsg] = useState('');

  useEffect(() => {
    let alive = true;
    setLoading(true); setErr('');
    (async () => {
      try {
        const res = await api(`/catalog/products/${params.slug}`);
        if (!alive) return;
        setData(res);
        const variants = res.variants || [];
        const ageGroup = search.get('ageGroup');
        let initial = variants[0];
        if (ageGroup) {
          const match = variants.find((v: any) => v.ageGroupLabel.toLowerCase() === ageGroup.toLowerCase());
          if (match) initial = match;
        }
        if (initial) setSelectedVariantId(initial._id);
        setActiveImage(0);
      } catch (e: any) {
        if (alive) setErr(e.message || 'Failed to load product');
      } finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, [params.slug, search]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  if (loading) return <LoadingState label="Loading product…" />;
  if (err || !data) return <div className="wrap" style={{ padding: '60px 24px' }}><div className="card"><EmptyState icon="package" title={err || 'Product not found'} description="This product may have moved or is no longer available." action={<Link className="btn btn-primary" href="/shop">Back to shop</Link>} /></div></div>;

  const { product, variants, reviews, reviewSummary, related } = data;
  const selected = variants.find((v: any) => v._id === selectedVariantId) || variants[0];
  const gallery: any[] = [
    ...(product.images || []),
    ...(selected?.images || []),
  ]
    .filter((im: any) => typeof im?.url === 'string' && im.url.trim())
    .filter((im: any, i: number, arr: any[]) => arr.findIndex(x => x.url === im.url) === i);
  const activeImageIndex = gallery.length ? Math.min(activeImage, gallery.length - 1) : 0;
  const selectedImage = gallery[activeImageIndex];
  const img = selectedImage?.url;
  const selectImage = (index: number) => {
    setActiveImage(Math.max(0, Math.min(index, Math.max(gallery.length - 1, 0))));
  };
  const handleGalleryPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start || event.pointerType !== 'touch' || gallery.length < 2) return;
    const deltaX = event.clientX - start.x;
    const deltaY = event.clientY - start.y;
    if (Math.abs(deltaX) < 40 || Math.abs(deltaX) <= Math.abs(deltaY) * 1.15) return;
    selectImage(activeImageIndex + (deltaX < 0 ? 1 : -1));
  };
  const price = selected ? (selected.effectivePrice ?? selected.discountedPrice ?? selected.price) : null;
  const hasDiscount = selected?.discountedPrice != null && selected.discountedPrice < selected.price;
  const savePct = hasDiscount ? Math.round(((selected.price - selected.discountedPrice) / selected.price) * 100) : 0;

  const cartQty = selected
    ? (entries.find((e) => e.productId === String(product._id) && e.variantId === String(selected._id))?.quantity || 0)
    : 0;

  const cartItem = () => ({
    productId: String(product._id),
    variantId: String(selected._id),
    product: {
      name: product.name,
      slug: product.slug,
      image: selected.images?.[0]?.url || product.images?.[0]?.url || '',
    },
    variant: {
      sku: selected.sku,
      ageGroupLabel: selected.ageGroupLabel,
      attributes: selected.attributes || [],
      stock: selected.stock,
      price: selected.price,
      discountedPrice: selected.discountedPrice,
    },
  });

  const changeCartQty = async (quantity: number) => {
    if (!selected || adding) return;
    setErr(''); setAdding(true);
    try {
      await setCartQuantity(user, cartItem(), quantity);
      setToast(quantity > 0
        ? `${product.name} (${selected.ageGroupLabel}) added to your bag`
        : `${product.name} removed from your bag`);
    } catch (e: any) {
      setErr(e.message || 'Could not update your bag');
    } finally { setAdding(false); }
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault(); setReviewMsg(''); setErr(''); setReviewBusy(true);
    try {
      const res = await api('/profile/reviews', {
        method: 'POST',
        json: { productId: product._id, rating: reviewRating, title: reviewTitle, comment: reviewComment },
      });
      setReviewMsg(res.message || 'Review submitted.');
      setReviewTitle(''); setReviewComment(''); setReviewRating(5);
      const refreshed = await api(`/catalog/products/${params.slug}`);
      setData(refreshed);
    } catch (error: any) {
      setReviewMsg(error.message || 'Could not submit review');
    } finally { setReviewBusy(false); }
  };

  return (
    <div className="wrap pdp">
      <nav className="breadcrumb" aria-label="Breadcrumb" style={{ margin: '26px 0 22px' }}>
        <Link href="/">Home</Link><span>/</span>
        <Link href="/shop">Shop</Link><span>/</span>
        <span style={{ color: 'var(--ink)' }}>{product.name}</span>
      </nav>

      <div className="pdp-grid">
        <div className="gallery">
          <div className="gallery-main" role="region" aria-label="Product image gallery"
            tabIndex={gallery.length > 1 ? 0 : undefined}
            onKeyDown={event => {
              if (event.key === 'ArrowLeft') { event.preventDefault(); selectImage(activeImageIndex - 1); }
              if (event.key === 'ArrowRight') { event.preventDefault(); selectImage(activeImageIndex + 1); }
            }}
            onPointerDown={event => {
              if (event.pointerType === 'touch') swipeStart.current = { x: event.clientX, y: event.clientY };
            }}
            onPointerUp={handleGalleryPointerUp}
            onPointerCancel={() => { swipeStart.current = null; }}>
            {img && unavailableImageSrc !== img ? (
              <ProductImage
                className="gallery-image"
                src={img}
                fallback={null}
                alt={selectedImage?.alt || product.name}
                onError={() => setUnavailableImageSrc(img)}
              />
            ) : (
              <span className="gallery-unavailable" role="status">
                {img ? 'Image unavailable' : 'No product images available'}
              </span>
            )}
            {gallery.length > 1 && (
              <>
                <button type="button" className="gallery-nav gallery-prev" aria-label="Previous product image"
                  disabled={activeImageIndex === 0} onClick={() => selectImage(activeImageIndex - 1)}>
                  <Icon name="arrow" size={18} />
                </button>
                <button type="button" className="gallery-nav gallery-next" aria-label="Next product image"
                  disabled={activeImageIndex === gallery.length - 1} onClick={() => selectImage(activeImageIndex + 1)}>
                  <Icon name="arrow" size={18} />
                </button>
                <span className="gallery-counter" aria-live="polite" aria-atomic="true">
                  {activeImageIndex + 1}/{gallery.length}
                </span>
              </>
            )}
            {hasDiscount && <span className="badge badge-blush">Save {savePct}%</span>}
            {product.isFeatured && <span className="badge badge-brand">Featured</span>}
          </div>
          {gallery.length > 1 && (
            <div className="gallery-thumbs" role="group" aria-label="Product images">
              {gallery.map((im: any, i: number) => (
                <button key={im.url} type="button" className={`thumb ${activeImageIndex === i ? 'active' : ''}`}
                  aria-label={`View image ${i + 1} of ${gallery.length}`} aria-pressed={activeImageIndex === i}
                  onClick={() => selectImage(i)}>
                  <ProductImage className="thumb-image" src={im.url} fallback={null} alt={im.alt || product.name} />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="pdp-info">
          <p className="eyebrow">{product.category?.name || 'Babycare'}</p>
          <h1>{product.name}</h1>
          {product.ageGroups?.length > 0 && (
            <div className="pdp-age-groups" aria-label="Global age groups">
              <span className="muted" style={{ fontSize: '.78rem', fontWeight: 600 }}>Age stages:</span>
              {product.ageGroups.map((label: string) => (
                <Link key={label} href={`/shop?ageGroup=${encodeURIComponent(label)}`} className="age-chip selected">{label}</Link>
              ))}
            </div>
          )}
          <a className="pdp-rating" href="#reviews" aria-label={`Read ${reviewSummary?.count || 0} product reviews`}>
            <StarRow rating={Math.round(reviewSummary?.average || 0)} />
            <span>{reviewSummary?.count ? `${reviewSummary.average.toFixed(1)} · ${reviewSummary.count} review${reviewSummary.count === 1 ? '' : 's'}` : 'No reviews yet'} <span aria-hidden="true">· Read reviews</span></span>
          </a>
          <p className="pdp-desc">{product.shortDescription || product.description}</p>

          <div className="price-block">
            <div className="price-row">
              <strong>{price != null ? formatINR(price) : '—'}</strong>
              {hasDiscount && <><s>{formatINR(selected.price)}</s><span className="badge badge-success">You save {formatINR(selected.price - selected.discountedPrice)}</span></>}
            </div>
            {selected && <p className="muted" style={{ fontSize: '.84rem' }}>SKU: <strong>{selected.sku}</strong> · Age: <strong>{selected.ageGroupLabel}</strong></p>}
            {selected?.attributes?.length > 0 && <p className="muted" style={{ fontSize: '.84rem' }}>{selected.attributes.map((attribute: any) => `${attribute.key}: ${attribute.value}`).join(' · ')}</p>}
            {selected && (
              <p className={`stock-line ${selected.stock > 0 ? 'in' : 'out'}`}>
                <i /> {selected.stock > 0 ? `In stock — ${selected.stock} available` : 'Out of stock for this age variant'}
              </p>
            )}
          </div>

          <div className="variant-section">
            <div className="variant-head"><span className="label" style={{ margin: 0 }}>Choose age variant</span><span className="muted" style={{ fontSize: '.78rem' }}>Price &amp; stock update instantly</span></div>
            <div className="variant-grid">
              {variants.map((v: any) => {
                const vp = v.effectivePrice ?? v.discountedPrice ?? v.price;
                return (
                  <button key={v._id} className={`variant-card ${selectedVariantId === v._id ? 'active' : ''} ${v.stock <= 0 ? 'disabled' : ''}`}
                    onClick={() => { setSelectedVariantId(v._id); setQty(1); setActiveImage(0); }}>
                    <strong>{v.ageGroupLabel}</strong>
                    {v.attributes?.length > 0 && <small>{v.attributes.map((attribute: any) => `${attribute.key}: ${attribute.value}`).join(' · ')}</small>}
                    <span>{formatINR(vp)}</span>
                    <small>{v.stock > 0 ? `${v.stock} left` : 'Sold out'}</small>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="buy-row">
            {cartQty > 0 ? (
              <>
                <div className="qty-stepper in-cart" aria-label={`Quantity of ${product.name} in bag`}>
                  <button type="button" aria-label="Decrease quantity" disabled={adding} onClick={() => changeCartQty(cartQty - 1)}><Icon name="minus" size={16} /></button>
                  <span aria-live="polite">{cartQty}</span>
                  <button type="button" aria-label="Increase quantity" disabled={adding || cartQty >= 20 || cartQty >= (selected?.stock || 0)} onClick={() => changeCartQty(cartQty + 1)}><Icon name="plus" size={16} /></button>
                </div>
                <Link href="/cart" className="btn btn-primary btn-lg" style={{ flex: 1 }}>
                  <Icon name="bag" size={18} /> View bag <span className="arr">→</span>
                </Link>
              </>
            ) : (
              <>
                <div className="qty-stepper">
                  <button type="button" aria-label="Decrease quantity" onClick={() => setQty(n => Math.max(1, n - 1))}><Icon name="minus" size={16} /></button>
                  <span aria-live="polite">{qty}</span>
                  <button type="button" aria-label="Increase quantity" onClick={() => setQty(n => Math.min(Math.min(20, selected?.stock || 20), n + 1))}><Icon name="plus" size={16} /></button>
                </div>
                <button className="btn btn-primary btn-lg" style={{ flex: 1 }} onClick={() => changeCartQty(qty)} disabled={!selected || selected.stock <= 0 || adding}>
                  {adding ? <><span className="spinner" /> Adding…</> : selected?.stock > 0 ? <><Icon name="bag" size={18} /> Add to bag <span className="arr">→</span></> : 'Out of stock'}
                </button>
              </>
            )}
          </div>
          {toast && <div className="notice notice--success" style={{ marginTop: 14 }}><Icon name="check" size={17} /> {toast} <Link href="/cart" className="textlink" style={{ marginLeft: 'auto' }}>View bag</Link></div>}
          {err && <div className="notice notice--error" style={{ marginTop: 14 }}>{err}</div>}

          <div className="assurance-row">
            <span><Icon name="leaf" size={17} /> Kind to skin</span>
            <span><Icon name="truck" size={17} /> Free shipping ₹999+</span>
            <span><Icon name="gift" size={17} /> Gift wrap available</span>
          </div>

          <div className="pdp-tabs">
            <div className="tab-bar" role="tablist">
              <button role="tab" aria-selected={tab === 'details'} className={tab === 'details' ? 'active' : ''} onClick={() => setTab('details')}>Description</button>
              <button role="tab" aria-selected={tab === 'specs'} className={tab === 'specs' ? 'active' : ''} onClick={() => setTab('specs')}>Specifications</button>
            </div>
            {tab === 'details' ? (
              <p className="muted" style={{ whiteSpace: 'pre-line', lineHeight: 1.75, fontSize: '.93rem' }}>{product.description}</p>
            ) : (
              <dl className="spec-list">
                {product.specifications?.length ? product.specifications.map((s: any, i: number) => (
                  <div key={i}><dt>{s.key}</dt><dd>{s.value}</dd></div>
                )) : <p className="muted">No specifications listed.</p>}
                <div><dt>Gender</dt><dd style={{ textTransform: 'capitalize' }}>{product.gender}</dd></div>
                <div><dt>Category</dt><dd>{product.category?.name}</dd></div>
              </dl>
            )}
          </div>
        </div>
      </div>

      {/* Reviews */}
      <section className="pdp-section" id="reviews">
        <div className="section-head" style={{ marginBottom: 20 }}>
          <div><p className="eyebrow">Real parent stories</p><h2>Reviews</h2></div>
          {reviewSummary?.count > 0 && <span className="badge badge-brand">{reviewSummary.count} review{reviewSummary.count === 1 ? '' : 's'}</span>}
        </div>
        <div className="rating-summary card">
          <div className="rating-overall">
            <strong>{reviewSummary?.count ? reviewSummary.average.toFixed(1) : '—'}</strong>
            <StarRow rating={Math.round(reviewSummary?.average || 0)} size={19} />
            <span className="muted">{reviewSummary?.count || 0} verified and community review{reviewSummary?.count === 1 ? '' : 's'}</span>
          </div>
          <div className="rating-breakdown" aria-label="Rating breakdown">
            {(reviewSummary?.breakdown || []).slice().reverse().map((entry: any) => (
              <div className="rating-breakdown-row" key={entry.rating}>
                <span>{entry.rating} star{entry.rating === 1 ? '' : 's'}</span>
                <div className="rating-track" aria-hidden="true"><span style={{ width: `${reviewSummary.count ? entry.count / reviewSummary.count * 100 : 0}%` }} /></div>
                <span className="muted">{entry.count}</span>
              </div>
            ))}
          </div>
        </div>
        {reviews?.length ? (
          <div className="review-grid">
            {reviews.map((r: any) => (
              <article key={r._id} className="card review-card">
                <div className="review-top"><span className="avatar-sm">{r.user?.name?.charAt(0) || 'P'}</span><div><strong>{r.user?.name || 'Customer'}</strong>{r.isVerifiedPurchase && <span className="badge badge-success">Verified purchase</span>}</div></div>
                <StarRow rating={r.rating} />
                {r.title && <strong style={{ fontSize: '.92rem' }}>{r.title}</strong>}
                <p className="muted" style={{ fontSize: '.9rem' }}>{r.comment}</p>
              </article>
            ))}
          </div>
        ) : (
          <div className="card"><EmptyState icon="star" title="No reviews yet" description="Tried this product? Be the first to share your experience with other parents." /></div>
        )}
        <div className="review-submit-prompt card">
          <div>
            <p className="eyebrow">Review this product</p>
            <p className="muted" style={{ fontSize: '.88rem', marginTop: 4 }}>Your rating is specific to {product.name}. Verified purchases publish immediately; other reviews appear after moderation. You can track approval status in My account.</p>
          </div>
          {reviewMsg && <p className="notice notice--success" style={{ marginTop: 10 }}>{reviewMsg}</p>}
          {user ? (
            <form onSubmit={submitReview} className="review-form">
              <div className="review-rating-stars" role="radiogroup" aria-label="Rating" aria-labelledby="pdp-rating-label"
                onKeyDown={event => {
                  const keys: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: -5, End: 5 };
                  const change = keys[event.key];
                  if (change === undefined) return;
                  event.preventDefault();
                  const next = Math.max(1, Math.min(5, change === -5 ? 1 : change === 5 ? 5 : reviewRating + change));
                  setReviewRating(next);
                  event.currentTarget.querySelector<HTMLButtonElement>(`[data-rating="${next}"]`)?.focus();
                }}>
                <span id="pdp-rating-label" className="label" style={{ width: '100%', marginBottom: 2 }}>Your rating</span>
                {[1, 2, 3, 4, 5].map(rating => (
                  <button key={rating} data-rating={rating} type="button" role="radio" aria-checked={reviewRating === rating}
                    aria-label={`${rating} out of 5 stars`} tabIndex={reviewRating === rating ? 0 : -1}
                    onClick={() => setReviewRating(rating)} className={rating <= reviewRating ? 'selected' : ''}>
                    <Icon name="star" size={22} fill={rating <= reviewRating} />
                  </button>
                ))}
                <span className="review-rating-value" aria-live="polite" style={{ alignSelf: 'center', fontSize: '.84rem', fontWeight: 700, marginLeft: 8 }}>{reviewRating}/5</span>
              </div>
              <input className="input" placeholder="Title (optional)" aria-label="Review title" value={reviewTitle} onChange={e => setReviewTitle(e.target.value)} />
              <textarea className="textarea" placeholder="Share your experience…" aria-label="Your review" value={reviewComment} onChange={e => setReviewComment(e.target.value)} required />
              <button className="btn btn-primary" type="submit" disabled={reviewBusy}>{reviewBusy ? 'Submitting…' : 'Post review'}</button>
            </form>
          ) : (
            <Link href="/login" className="btn btn-outline">Sign in to write a review <Icon name="arrow" size={16} /></Link>
          )}
        </div>
      </section>

      {/* Related */}
      {related?.length > 0 && (
        <section className="pdp-section">
          <div className="section-head"><div><p className="eyebrow">You might also love</p><h2>More from this collection</h2></div><Link href="/shop" className="textlink">See everything →</Link></div>
          <div className="related-grid">{related.map((p: any) => <ProductCard key={p._id} product={p} onNotify={setToast} />)}</div>
        </section>
      )}

      <Toast message={toast} />

      <style jsx>{`
        .pdp { padding-bottom: 30px; }
        .pdp-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 52px; align-items: start; }
        .gallery-main { position: relative; display: grid; place-items: center; aspect-ratio: 1 / 1; border-radius: 30px; overflow: hidden; background: rgb(var(--brand-50)); border: 1px solid var(--line); touch-action: pan-y; user-select: none; }
        .gallery-main :global(.gallery-image) { display: block; width: 100%; height: 100%; object-fit: contain; object-position: center; }
        .gallery-unavailable { display: grid; place-items: center; width: 100%; height: 100%; padding: 18px; color: var(--ink2); font-size: .9rem; font-weight: 600; text-align: center; }
        .gallery-main :global(.badge) { position: absolute; top: 18px; left: 18px; margin-right: 8px; }
        .gallery-thumbs { display: flex; gap: 10px; margin-top: 12px; flex-wrap: wrap; }
        .thumb { width: 76px; height: 76px; min-height: 76px; padding: 0; border-radius: 14px; overflow: hidden; border: 2px solid transparent; background: rgb(var(--brand-50)); }
        .thumb.active { border-color: var(--primary); }
        .thumb:focus-visible { outline: 3px solid var(--primary); outline-offset: 2px; }
        .thumb :global(.thumb-image) { width: 100%; height: 100%; object-fit: contain; }
        .gallery-nav { position: absolute; top: 50%; z-index: 2; display: grid; place-items: center; width: 44px; height: 44px; min-height: 44px; padding: 0; border: 1px solid var(--line); border-radius: 50%; background: rgb(255 255 255 / .94); color: var(--ink); transform: translateY(-50%); transition: background .18s ease, color .18s ease, opacity .18s ease; }
        .gallery-nav:hover:not(:disabled) { background: #fff; color: rgb(var(--brand-700)); }
        .gallery-nav:focus-visible { outline: 3px solid var(--primary); outline-offset: 2px; }
        .gallery-nav:disabled { opacity: .45; cursor: not-allowed; }
        .gallery-prev { left: 14px; }
        .gallery-prev svg { transform: rotate(180deg); }
        .gallery-next { right: 14px; }
        .gallery-counter { display: inline-flex; position: absolute; right: 12px; bottom: 12px; z-index: 2; align-items: center; min-height: 30px; padding: 4px 10px; border: 1px solid rgb(var(--line-rgb) / .7); border-radius: 999px; background: rgb(255 255 255 / .94); color: var(--ink); font-size: .78rem; font-weight: 700; }
        .pdp-info h1 { font-size: clamp(2rem, 3.8vw, 3rem); margin: 12px 0 10px; }
        .pdp-rating { display: inline-flex; align-items: center; gap: 9px; font-size: .84rem; color: var(--ink2); font-weight: 600; margin-bottom: 12px; text-decoration: none; border-radius: 6px; }
        .pdp-rating:hover { color: rgb(var(--brand-700)); text-decoration: underline; }
        .pdp-rating:focus-visible { outline: 3px solid var(--primary); outline-offset: 3px; }
        .pdp-desc { color: var(--ink2); font-size: .98rem; }
        .pdp-age-groups { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 10px; }
        .pdp-age-groups .age-chip { text-decoration: none; }
        .pdp-age-groups .age-chip:hover { border-color: var(--primary); }
        .price-block { margin-top: 22px; padding: 18px 20px; border-radius: 20px; background: rgb(var(--brand-50)); border: 1px solid rgb(var(--brand-200) / .6); }
        .price-row { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; }
        .price-row strong { font-size: 2rem; font-weight: 700; letter-spacing: -.04em; }
        .price-row s { color: var(--ink3); font-size: 1rem; }
        .stock-line { display: flex; align-items: center; gap: 7px; font-size: .82rem; font-weight: 700; margin-top: 6px; }
        .stock-line i { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
        .stock-line.in { color: var(--mint); } .stock-line.out { color: var(--rose); }
        .variant-section { margin-top: 24px; }
        .variant-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 8px; margin-bottom: 12px; }
        .variant-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(128px, 1fr)); gap: 10px; }
        .variant-card { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 12px 14px; border-radius: 16px; border: 1.5px solid var(--line); background: #fff; text-align: left; transition: all .2s; }
        .variant-card strong { font-size: .9rem; }
        .variant-card span { font-size: .9rem; font-weight: 700; color: rgb(var(--brand-700)); }
        .variant-card small { font-size: .72rem; color: var(--ink2); }
        .variant-card:hover { border-color: rgb(var(--brand-300)); }
        .variant-card.active { border-color: var(--primary); background: rgb(var(--brand-50)); box-shadow: 0 0 0 3px rgb(139 92 246 / .12); }
        .variant-card.disabled { opacity: .55; }
        .buy-row { display: flex; align-items: center; gap: 12px; margin-top: 24px; }
        .qty-stepper { display: inline-flex; align-items: center; background: #fff; border: 1px solid var(--line); border-radius: 999px; height: 52px; padding: 4px; }
        .qty-stepper button { width: 40px; height: 40px; min-height: 40px; border: 0; background: transparent; border-radius: 50%; display: grid; place-items: center; color: var(--ink); }
        .qty-stepper button:hover { background: rgb(var(--brand-100)); }
        .qty-stepper span { min-width: 32px; text-align: center; font-weight: 700; }
        .assurance-row { display: flex; flex-wrap: wrap; gap: 16px; margin-top: 22px; padding-top: 18px; border-top: 1px solid var(--line); font-size: .82rem; font-weight: 600; color: var(--ink2); }
        .assurance-row span { display: inline-flex; align-items: center; gap: 6px; }
        .assurance-row :global(svg) { color: rgb(var(--brand-700)); }
        .pdp-tabs { margin-top: 26px; }
        .tab-bar { display: flex; gap: 6px; border-bottom: 1px solid var(--line); margin-bottom: 16px; }
        .tab-bar button { background: none; border: 0; border-bottom: 2px solid transparent; padding: 10px 16px; font-weight: 700; font-size: .9rem; color: var(--ink2); min-height: 42px; }
        .tab-bar button.active { color: rgb(var(--brand-700)); border-color: var(--primary); }
        .spec-list { display: grid; gap: 10px; font-size: .9rem; }
        .spec-list div { display: flex; gap: 12px; padding-bottom: 9px; border-bottom: 1px solid rgb(var(--line-rgb) / .6); }
        .spec-list dt { color: var(--ink2); min-width: 120px; } .spec-list dd { margin: 0; font-weight: 600; }
        .pdp-section { margin-top: 64px; }
        .rating-summary { padding: 22px; display: grid; grid-template-columns: minmax(180px, .7fr) 1.3fr; gap: 28px; margin-bottom: 22px; }
        .rating-overall { display: flex; flex-direction: column; align-items: flex-start; gap: 7px; }
        .rating-overall strong { font-size: 2.4rem; line-height: 1; }
        .rating-overall :global(.stars) { color: #b7791f; }
        .rating-overall .muted { font-size: .8rem; }
        .rating-breakdown { display: flex; flex-direction: column; justify-content: center; gap: 8px; }
        .rating-breakdown-row { display: grid; grid-template-columns: 55px minmax(60px, 1fr) 30px; gap: 10px; align-items: center; font-size: .8rem; }
        .rating-track { height: 8px; border-radius: 99px; overflow: hidden; background: rgb(var(--brand-100)); }
        .rating-track span { display: block; height: 100%; background: #d69e2e; border-radius: inherit; }
        .review-submit-prompt { margin-top: 22px; padding: 20px; border-radius: 18px; display: flex; flex-direction: column; gap: 14px; }
        .review-form { display: flex; flex-direction: column; gap: 10px; max-width: 560px; }
        .review-form .btn { align-self: flex-start; }
        .review-rating-stars { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
        .review-rating-stars button { background: none; border: 0; padding: 2px; cursor: pointer; color: var(--ink3); display: grid; place-items: center; }
        .review-rating-stars button.selected { color: #b7791f; }
        .qty-stepper.in-cart { background: var(--ink); border-color: var(--ink); color: #fff; }
        .qty-stepper.in-cart button { color: #fff; }
        .qty-stepper.in-cart button:hover { background: rgb(255 255 255 / .18); }
        .review-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px; }
        .review-card { padding: 20px; display: flex; flex-direction: column; gap: 10px; }
        .review-top { display: flex; align-items: center; gap: 10px; }
        .avatar-sm { width: 36px; height: 36px; border-radius: 50%; background: rgb(var(--brand-100)); color: rgb(var(--brand-700)); display: grid; place-items: center; font-weight: 700; }
        .review-top div { display: flex; flex-direction: column; gap: 3px; font-size: .88rem; }
        .related-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 18px; }
        @media (max-width: 960px) {
          .pdp-grid { grid-template-columns: 1fr; gap: 32px; }
          .related-grid { grid-template-columns: repeat(2, 1fr); }
          .gallery-thumbs { flex-wrap: nowrap; overflow-x: auto; padding: 2px 2px 6px; scrollbar-width: thin; }
          .thumb { flex: 0 0 68px; width: 68px; height: 68px; min-height: 68px; }
        }
        @media (max-width: 520px) { .related-grid { grid-template-columns: 1fr; } .buy-row { flex-wrap: wrap; } .rating-summary { grid-template-columns: 1fr; gap: 18px; } }
      `}</style>
    </div>
  );
}
