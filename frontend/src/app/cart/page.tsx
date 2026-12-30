'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api, formatINR } from '@/lib/api';
import { GiftOptions } from '@/components/GiftOptions';
import { useAuth } from '@/lib/auth';
import { clearGuestCart, mergeGuestCartIntoAccount, readGuestCart, readGuestExtras, writeGuestCart, writeGuestExtras, subscribeToGuestCart } from '@/lib/guestCart.mjs';
import { EmptyState, Icon, LoadingState, PageHero, Toast } from '@/components/ui';
import { ProductImage } from '@/components/ProductImage';

export default function CartPage() {
  return <CartInner />;
}

type Nudge = { code: string; description: string; minOrderValue: number; subtotal: number; shortfall: number };
type MovDetails = { code: 'MIN_ORDER_VALUE'; couponCode: string; minOrderValue: number; subtotal: number; shortfall: number; description: string };

function CartInner() {
  const { user } = useAuth();
  const [cart, setCart] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [coupon, setCoupon] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [nudge, setNudge] = useState<Nudge | null>(null);
  const [nudgeDismissed, setNudgeDismissed] = useState(false);

  const dismissedCode = () => {
    try { return window.sessionStorage.getItem('shishuvan_dismissed_nudge') || ''; } catch { return ''; }
  };
  const rememberDismissed = (code?: string) => {
    if (!code) return;
    try { window.sessionStorage.setItem('shishuvan_dismissed_nudge', code); } catch { /* storage unavailable */ }
  };
  const dismissNudge = () => {
    rememberDismissed(nudge?.code);
    dismissNudge();
  };

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      if (user) {
        const guestItems = readGuestCart();
        const response = guestItems.length
          ? await mergeGuestCartIntoAccount(api)
          : (await api('/cart')).cart;
        if (guestItems.length) clearGuestCart();
        setCart(response);
        setNudge(response.couponNudge && response.couponNudge.code !== dismissedCode() ? response.couponNudge : null);
      } else {
        const guestItems = readGuestCart();
        const extras = readGuestExtras();
        if (!guestItems.length) {
          setCart(null);
          return;
        }
        const quote = await api('/catalog/cart-quote', {
          method: 'POST',
          json: {
            items: guestItems.map((item: any) => ({
              productId: item.productId, variantId: item.variantId, quantity: item.quantity,
            })),
            giftWrap: extras.giftWrap,
            customMessage: extras.customMessage,
          },
        });
        setCart(quote.cart);
        setNudge(quote.cart.couponNudge && quote.cart.couponNudge.code !== dismissedCode() ? quote.cart.couponNudge : null);
      }
    } catch (e: any) { setErr(e.message); }
    finally { setLoading(false); }
  }, [user]);
  useEffect(() => {
    load();
    const unsubscribe = subscribeToGuestCart(() => { load(true); });
    return unsubscribe;
  }, [load]);

  // Open the reminder automatically when a locked coupon becomes available.
  useEffect(() => {
    if (cart?.couponNudge && !nudgeDismissed && cart.couponNudge.code !== dismissedCode()) setNudge(cart.couponNudge);
  }, [cart?.couponNudge, nudgeDismissed]);

  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(''), 3200);
    return () => clearTimeout(t);
  }, [msg]);

  const updateQty = async (itemId: string, quantity: number) => {
    setErr(''); setMsg('');
    try {
      if (user) {
        const res = await api(`/cart/items/${itemId}`, { method: 'PATCH', json: { quantity } });
        setCart(res.cart);
      } else {
        const current = readGuestCart();
        const variantId = cart?.items?.find((i: any) => i._id === itemId)?.variant?._id || itemId;
        const target = current.find((item: any) => item.variantId === variantId);
        if (target && quantity > (target.variant?.stock ?? 20)) throw new Error(`Only ${target.variant.stock} unit(s) available`);
        writeGuestCart(current.map((item: any) => item.variantId === variantId ? { ...item, quantity } : item));
      }
    }
    catch (e: any) { setErr(e.message); }
  };
  const removeItem = async (itemId: string) => {
    setErr(''); setMsg('');
    try {
      if (user) {
        const res = await api(`/cart/items/${itemId}`, { method: 'DELETE' });
        setCart(res.cart);
      } else {
        const variantId = cart?.items?.find((i: any) => i._id === itemId)?.variant?._id || itemId;
        writeGuestCart(readGuestCart().filter((item: any) => item.variantId !== variantId));
      }
    }
    catch (e: any) { setErr(e.message); }
  };
  const applyCoupon = async () => {
    if (!user) { setErr('Sign in to apply a coupon. Your guest cart will be kept.'); return; }
    setErr(''); setMsg(''); setNudge(null);
    try {
      const res = await api('/cart/coupon', { method: 'POST', json: { code: coupon } });
      setCart(res.cart); setMsg(res.message || 'Coupon applied'); setNudgeDismissed(false);
    } catch (e: any) {
      const details = e.data?.details as MovDetails | undefined;
      if (details?.code === 'MIN_ORDER_VALUE') {
        setNudge({
          code: details.couponCode,
          description: details.description,
          minOrderValue: details.minOrderValue,
          subtotal: details.subtotal,
          shortfall: details.shortfall,
        });
        setNudgeDismissed(false);
        setMsg('');
      } else setErr(e.message);
    }
  };
  const removeCoupon = async () => {
    if (!user) return;
    setErr(''); setMsg('');
    try { const res = await api('/cart/coupon', { method: 'DELETE' }); setCart(res.cart); setCoupon(''); }
    catch (e: any) { setErr(e.message); }
  };

  if (loading) return <LoadingState label="Opening your bag…" />;

  const progress = nudge ? Math.min(100, Math.round((nudge.subtotal / nudge.minOrderValue) * 100)) : 0;

  return (
    <div>
      <PageHero
        breadcrumb={[{ label: 'Home', href: '/' }, { label: 'Your bag' }]}
        eyebrow="Almost ready"
        title="Your little one’s bag."
        lead="Review your selected babycare essentials before checkout."
      />

      <div className="wrap" style={{ paddingTop: 32, paddingBottom: 72 }}>
        {err && <p className="notice notice--error" style={{ marginBottom: 18 }}>{err}</p>}

        {nudge && (
          <div className="notice notice--warning" style={{ marginBottom: 22, justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <span>
              Add <strong>{formatINR(nudge.shortfall)}</strong> more to unlock <strong>{nudge.code}</strong>.
              {nudge.description && ` ${nudge.description}`}
            </span>
            <button className="textlink" style={{ background: 'none', border: 0, padding: 0, fontSize: '.84rem' }} onClick={() => { dismissNudge(); }}>Dismiss</button>
          </div>
        )}

        {!cart?.items?.length ? (
          <div className="card">
            <EmptyState
              icon="bag"
              title="Your bag is still empty"
              description="Good things are waiting. Explore our age-fit babycare essentials and find something they'll love."
              action={<Link href="/shop" className="btn btn-primary">Explore the shop <Icon name="arrow" size={18} /></Link>}
            />
          </div>
        ) : (
          <div className="cart-layout">
            <div>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 16, gap: 12 }}>
                <h2 style={{ fontSize: '1.35rem' }}>{cart.items.length} {cart.items.length === 1 ? 'item' : 'items'} in your bag</h2>
                <Link href="/shop" className="textlink" style={{ fontSize: '.88rem' }}>Keep shopping</Link>
              </div>

              <div className="cart-items">
                {cart.items.map((item: any) => (
                  <article key={item._id} className="card cart-item">
                    <Link href={`/product/${item.product.slug}`} className="cart-item-media">
                      <ProductImage src={item.product.image} alt={item.product.name} />
                    </Link>
                    <div className="cart-item-body">
                      <div className="cart-item-top">
                        <div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                            <span className="badge badge-brand">Age: {item.variant.ageGroupLabel}</span>
                            <span className="badge badge-muted">SKU: {item.variant.sku}</span>
                            {item.variant.attributes?.map((attribute: any) => <span key={`${attribute.key}:${attribute.value}`} className="badge badge-muted">{attribute.key}: {attribute.value}</span>)}
                          </div>
                          <Link href={`/product/${item.product.slug}`} className="cart-item-title">{item.product.name}</Link>
                          <p className="muted" style={{ fontSize: '.84rem', marginTop: 4 }}>Unit price: {formatINR(item.unitPrice)}</p>
                        </div>
                        <p className="cart-item-price">{formatINR(item.lineTotal)}</p>
                      </div>
                      {!item.inStock && <p className="notice notice--error" style={{ marginTop: 10, padding: '8px 12px', fontSize: '.8rem' }}>Only {item.availableStock} available. Please update quantity.</p>}
                      <div className="cart-item-actions">
                        <div className="qty-stepper" aria-label={`Quantity for ${item.product.name}`}>
                          <button type="button" aria-label="Decrease quantity" disabled={item.quantity <= 1} onClick={() => updateQty(item._id, Math.max(1, item.quantity - 1))}><Icon name="minus" size={15} /></button>
                          <input type="number" min={1} max={20} value={item.quantity} aria-label="Quantity" onChange={e => updateQty(item._id, Math.max(1, parseInt(e.target.value || '1', 10)))} />
                          <button type="button" aria-label="Increase quantity" disabled={item.quantity >= 20} onClick={() => updateQty(item._id, Math.min(20, item.quantity + 1))}><Icon name="plus" size={15} /></button>
                        </div>
                        <button type="button" className="cart-remove" onClick={() => removeItem(item._id)}><Icon name="trash" size={15} /> Remove</button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </div>

            <aside className="cart-sidebar">
              <div className="card panel-pad" style={{ position: 'sticky', top: 96 }}>
                <p className="eyebrow">Order summary</p>
                <h2 style={{ fontSize: '1.45rem', marginTop: 6, marginBottom: 18 }}>The details</h2>
                <div className="summary-rows">
                  <div><span className="muted">Subtotal</span><span>{formatINR(cart.subtotal)}</span></div>
                  <div><span className="muted">Automatic discounts</span><span className="amount-save">-{formatINR(cart.discountTotal)}</span></div>
                  <div><span className="muted">Coupon discount</span><span className="amount-save">-{formatINR(cart.couponDiscount)}</span></div>
                  <div><span className="muted">Shipping</span><span>{cart.shippingCharge === 0 ? <span className="badge badge-success">Free</span> : formatINR(cart.shippingCharge)}</span></div>
                  {cart.giftWrapCharge > 0 && <div><span className="muted">Gift wrap</span><span>{formatINR(cart.giftWrapCharge)}</span></div>}
                  {cart.customMessageCharge > 0 && <div><span className="muted">Custom message</span><span>{formatINR(cart.customMessageCharge)}</span></div>}
                </div>
                <div className="summary-total"><span>Total</span><span>{formatINR(cart.grandTotal)}</span></div>

                {user ? <div style={{ marginTop: 22 }}>
                  <label className="label" htmlFor="coupon-input">Have a coupon code?</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input id="coupon-input" className="input" value={coupon} onChange={e => setCoupon(e.target.value)} placeholder="WELCOME10" onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); applyCoupon(); } }} />
                    <button type="button" className="btn btn-outline" onClick={applyCoupon} style={{ paddingInline: 18 }}>Apply</button>
                  </div>
                  {cart.couponCode && (
                    <div className="coupon-applied">
                      <span><Icon name="tag" size={15} /> Applied: <strong>{cart.couponCode}</strong></span>
                      <button type="button" onClick={removeCoupon} className="textlink" style={{ background: 'none', border: 0, padding: 0, fontSize: '.78rem' }}>Remove</button>
                    </div>
                  )}
                </div> : <p className="subtle" style={{ marginTop: 18 }}>Sign in to apply a coupon. Your guest bag is saved on this device.</p>}

                <Link href="/checkout" className="btn btn-primary btn-block" style={{ marginTop: 22 }}>
                  {user ? 'Proceed to checkout' : 'Continue to checkout'} <Icon name="arrow" size={18} className="arr" />
                </Link>
                <p className="subtle" style={{ marginTop: 12, fontSize: '.76rem', textAlign: 'center' }}>Prices and stock are revalidated at checkout.</p>
              </div>

              <GiftOptions cart={cart} guest={!user} onCartChange={(next) => {
                if (user) setCart(next);
                else {
                  writeGuestExtras({ giftWrap: next.giftWrap, customMessage: next.customMessage });
                  setCart((current: any) => ({ ...current, ...next }));
                }
              }} />
            </aside>
          </div>
        )}
      </div>

      {/* Coupon minimum-order-value reminder */}
      {nudge && user && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="coupon-nudge-title" onClick={() => { dismissNudge(); }}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <span className="empty-icon" style={{ width: 54, height: 54, borderRadius: 18, marginBottom: 14 }}><Icon name="tag" size={24} /></span>
            <p className="eyebrow">Almost there</p>
            <h2 id="coupon-nudge-title">Unlock {nudge.code}</h2>
            <p>
              {nudge.description || 'A little more in your bag unlocks this offer.'} Add{' '}
              <strong style={{ color: 'var(--ink)' }}>{formatINR(nudge.shortfall)}</strong> more to reach {formatINR(nudge.minOrderValue)}.
            </p>
            <div style={{ marginTop: 22 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '.85rem', marginBottom: 8, fontWeight: 600 }}>
                <span>{formatINR(nudge.subtotal)}</span>
                <span>{formatINR(nudge.minOrderValue)}</span>
              </div>
              <div className="progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
                <span style={{ width: `${progress}%` }} />
              </div>
              <p className="subtle" style={{ fontSize: '.78rem', marginTop: 8 }}>{progress}% of the way there</p>
            </div>
            <div className="modal-actions">
              <Link href="/shop" className="btn btn-primary" onClick={() => { dismissNudge(); }}>Continue shopping</Link>
              <button type="button" className="btn btn-outline" onClick={() => { dismissNudge(); }}>Maybe later</button>
            </div>
          </div>
        </div>
      )}
      <Toast message={msg} />
    </div>
  );
}
