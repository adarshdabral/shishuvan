'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, formatINR } from '@/lib/api';
import { GiftOptions } from '@/components/GiftOptions';
import { useAuth } from '@/lib/auth';
import { clearGuestCart, mergeGuestCartIntoAccount, readGuestCart, readGuestExtras, writeGuestExtras } from '@/lib/guestCart.mjs';
import { EmptyState, Icon, LoadingState, PageHero, StatusBadge } from '@/components/ui';

const IDEMPOTENCY_KEY = 'shishuvan_checkout_idempotency';
const CASHFREE_SCRIPT = 'https://sdk.cashfree.com/js/v3/cashfree.js';
let scriptPromise: Promise<any> | null = null;

function loadCashfreeSdk(): Promise<any> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Payment is unavailable'));
  if ((window as any).Cashfree) return Promise.resolve((window as any).Cashfree);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = CASHFREE_SCRIPT;
      s.async = true;
      s.onload = () => resolve((window as any).Cashfree);
      s.onerror = () => { scriptPromise = null; reject(new Error('Payment is temporarily unavailable. Please try again.')); };
      document.head.appendChild(s);
    });
  }
  return scriptPromise;
}

function getIdempotencyKey() {
  try {
    let key = window.sessionStorage.getItem(IDEMPOTENCY_KEY);
    if (!key || key.length < 8) {
      key = typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `sv-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      window.sessionStorage.setItem(IDEMPOTENCY_KEY, key);
    }
    return key;
  } catch {
    return `sv-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
}

function clearCheckoutKeys() {
  try {
    window.sessionStorage.removeItem(IDEMPOTENCY_KEY);
    window.sessionStorage.removeItem('shishuvan_checkout_address');
  } catch { /* storage unavailable */ }
}

type PaymentIntent = {
  provider: string;
  environment?: string;
  orderId: string;
  paymentSessionId?: string;
  amount: number;
  currency: string;
  status: string;
  testMode: boolean;
  message: string;
};

export default function CheckoutPage() {
  return <CheckoutInner />;
}

function CheckoutInner() {
  const { user } = useAuth();
  const router = useRouter();
  const [cart, setCart] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [placing, setPlacing] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [err, setErr] = useState('');
  const [payError, setPayError] = useState('');
  const [stage, setStage] = useState<'form' | 'dialog' | 'success' | 'failed'>('form');
  const [activeOrder, setActiveOrder] = useState<any>(null);
  const [intent, setIntent] = useState<PaymentIntent | null>(null);
  const [addr, setAddr] = useState({
    fullName: '', phone: '', email: '', line1: '', line2: '', city: '', state: '', pincode: '', country: 'India'
  });
  const [savedAddresses, setSavedAddresses] = useState<any[]>([]);
  const [paymentsEnabled, setPaymentsEnabled] = useState(true);

  useEffect(() => {
    const savedAddress = window.sessionStorage.getItem('shishuvan_checkout_address');
    if (savedAddress) {
      try {
        setAddr(address => ({ ...address, ...JSON.parse(savedAddress) }));
      } catch {
        setErr('Saved checkout details could not be restored. Please review your delivery details.');
      }
    } else if (user) {
      setAddr(a => ({ ...a, fullName: user.name || '', email: user.email || '', phone: (user as any).phone || '' }));
    }
  }, [user]);

  useEffect(() => {
    if (user) api('/profile/me').then(r => setSavedAddresses(r.user?.addresses || [])).catch(() => {});
    api('/catalog/settings').then(r => setPaymentsEnabled(r.settings?.paymentsEnabled !== false)).catch(() => {});
  }, [user]);

  // Cashfree Hosted Checkout returns the shopper to /checkout?order_id=...
  // Poll the order until the signed webhook confirms payment server-side.
  useEffect(() => {
    const returnOrderId = new URLSearchParams(window.location.search).get('order_id');
    if (!returnOrderId) return;
    let cancelled = false;
    setVerifying(true);
    (async () => {
      for (let attempt = 0; attempt < 8 && !cancelled; attempt++) {
        try {
          const res = await api(`/orders/my/${encodeURIComponent(returnOrderId)}`);
          const o = res.order;
          if (o?.paymentStatus === 'paid') {
            setActiveOrder(o);
            setStage('success');
            clearCheckoutKeys();
            window.history.replaceState({}, '', '/checkout');
            return;
          }
          if (o && ['failed', 'cancelled'].includes(o.paymentStatus)) {
            setActiveOrder(o);
            setStage('failed');
            window.history.replaceState({}, '', '/checkout');
            return;
          }
        } catch { /* keep polling while webhook is in flight */ }
        await new Promise(resolve => setTimeout(resolve, 1200));
      }
      if (!cancelled) {
        setPayError('We are still confirming your payment with the gateway. Check your order page in a moment.');
        setStage('failed');
        window.history.replaceState({}, '', '/checkout');
      }
    })().finally(() => { if (!cancelled) setVerifying(false); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => { (async () => {
    try {
      if (user) {
        const guestItems = readGuestCart();
        const nextCart = guestItems.length
          ? await mergeGuestCartIntoAccount(api)
          : (await api('/cart')).cart;
        if (guestItems.length) clearGuestCart();
        setCart(nextCart);
      } else {
        const guestItems = readGuestCart();
        const extras = readGuestExtras();
        if (!guestItems.length) { setCart(null); return; }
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
      }
    }
    catch (e: any) { setErr(e.message); }
    finally { setLoading(false); }
  })(); }, [user]);

  const verifyOrder = useCallback(async (order: any, paymentId: string, signature: string) => {
    setVerifying(true); setPayError('');
    try {
      const res = await api('/orders/verify-payment', {
        method: 'POST',
        json: { orderId: order._id, paymentId, signature },
      });
      setActiveOrder(res.order);
      setStage('success');
      clearCheckoutKeys();
    } catch (e: any) {
      setPayError(e.message || 'We could not confirm your payment. Please try again.');
      setActiveOrder(order);
      setStage('failed');
    } finally {
      setVerifying(false);
    }
  }, []);

  const markFailed = useCallback(async (order: any, reason?: string) => {
    try {
      const res = await api('/orders/fail-payment', {
        method: 'POST',
        json: { orderId: order._id, ...(reason ? { reason } : {}) },
      });
      setActiveOrder(res.order);
    } catch {
      setActiveOrder(order);
    }
    setStage('failed');
  }, []);

  const openPayment = useCallback(async (paymentIntent: PaymentIntent, order: any) => {
    setIntent(paymentIntent);
    setActiveOrder(order);
    setPayError('');
    if (paymentIntent.testMode) {
      setStage('dialog');
      return;
    }
    try {
      const CashfreeFactory = await loadCashfreeSdk();
      if (typeof CashfreeFactory !== 'function') throw new Error('Payment is temporarily unavailable. Please try again.');
      if (!paymentIntent.paymentSessionId) throw new Error('Payment session is not ready. Please try again.');
      const cf = await CashfreeFactory({ mode: paymentIntent.environment === 'production' ? 'production' : 'sandbox' });
      // Hosted Web Checkout redirects to CASHFREE_RETURN_URL on completion;
      // the server confirms payment via the signed webhook and direct API check.
      await cf.checkout({ paymentSessionId: paymentIntent.paymentSessionId, redirectTarget: '_self' });
    } catch (e: any) {
      await markFailed(order, e.message);
    }
  }, [markFailed]);

  const placeOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      try {
        window.sessionStorage.setItem('shishuvan_checkout_address', JSON.stringify(addr));
      } catch {
        setErr('Your delivery details could not be saved. Please try again or enable browser storage.');
        return;
      }
      router.push('/login?next=%2Fcheckout');
      return;
    }
    if (addr.country.toLowerCase() === 'india' && !/^\d{6}$/.test(addr.pincode.trim())) {
      setErr('Indian PIN codes must be exactly 6 digits.');
      return;
    }
    setErr(''); setPlacing(true);
    try {
      const res = await api('/orders/checkout', {
        method: 'POST',
        json: { shippingAddress: addr, idempotencyKey: getIdempotencyKey() },
      });
      await openPayment(res.payment, res.order);
    } catch (e: any) {
      setErr(e.message || 'Could not place order');
    } finally { setPlacing(false); }
  };

  const handleRetry = async () => {
    if (!activeOrder) return;
    setErr(''); setPayError(''); setPlacing(true);
    try {
      const res = await api('/orders/retry-payment', {
        method: 'POST',
        json: { orderId: activeOrder._id },
      });
      await openPayment(res.payment, res.order);
    } catch (e: any) {
      setErr(e.message || 'Could not restart payment');
    } finally { setPlacing(false); }
  };

  // Simulated payment dialog for automated/development environments; never
  // displays any third-party payment brand to the customer.
  const simulateSuccess = () => {
    if (!activeOrder || !intent) return;
    const paymentId = `pay_sim_${Math.random().toString(36).slice(2, 12)}`;
    // In test mode the server accepts a simulated signature bound to this provider order.
    const signature = `sim_${intent.orderId}|${paymentId}`;
    verifyOrder(activeOrder, paymentId, signature);
  };

  if (loading) return <LoadingState label="Preparing checkout…" />;

  if (stage === 'success' && activeOrder) {
    return (
      <div>
        <PageHero
          breadcrumb={[{ label: 'Home', href: '/' }, { label: 'Order placed' }]}
          eyebrow="Payment confirmed"
          title={`Thank you, ${addr.fullName.split(' ')[0]}!`}
          lead={`Your payment for order ${activeOrder.orderNumber} is confirmed. We'll keep you posted as it makes its way to your little one.`}
        >
          <div className="checkout-steps" aria-label="Checkout progress">
            <span className="checkout-step done"><Icon name="check" size={15} /> Bag</span>
            <span className="checkout-step-line" />
            <span className="checkout-step done"><Icon name="check" size={15} /> Details</span>
            <span className="checkout-step-line" />
            <span className="checkout-step done"><Icon name="check" size={15} /> Payment confirmed</span>
          </div>
        </PageHero>

        <div className="wrap" style={{ paddingTop: 36, paddingBottom: 80 }}>
          <div className="order-success">
            <div className="card panel-pad">
              <span className="success-mark"><Icon name="check" size={30} /></span>
              <h2 style={{ fontSize: '1.65rem', marginTop: 16 }}>Your order is confirmed.</h2>
              <p className="muted" style={{ marginTop: 6 }}>
                Order <strong style={{ color: 'var(--ink)' }}>{activeOrder.orderNumber}</strong> · <StatusBadge value={activeOrder.paymentStatus} /> · <StatusBadge value={activeOrder.fulfillmentStatus} />
              </p>

              <div className="notice notice--success" style={{ marginTop: 22 }}>
                <Icon name="check" size={20} style={{ flexShrink: 0, marginTop: 2 }} />
                <span><strong>Payment received.</strong> Your items are reserved and being prepared for dispatch.</span>
              </div>

              <div className="summary-rows" style={{ marginTop: 24 }}>
                <div><span className="muted">Total paid</span><strong>{formatINR(activeOrder.grandTotal)}</strong></div>
                {!!activeOrder.giftWrapCharge && <div><span className="muted">Gift wrap</span><span>{formatINR(activeOrder.giftWrapCharge)}</span></div>}
                {!!activeOrder.customMessageCharge && <div><span className="muted">Custom message</span><span>{formatINR(activeOrder.customMessageCharge)}</span></div>}
                <div><span className="muted">Payment</span><span>Confirmed</span></div>
                <div><span className="muted">Order status</span><span className="capitalize">{activeOrder.fulfillmentStatus.replace(/_/g, ' ')}</span></div>
              </div>

              {(activeOrder.giftWrap || activeOrder.customMessage) && (
                <div className="notice notice--success" style={{ marginTop: 18, flexDirection: 'column', gap: 6 }}>
                  {activeOrder.giftWrap && <p>Gift wrap added to this order.</p>}
                  {activeOrder.customMessage && <p>Your note: “{activeOrder.customMessage}”</p>}
                </div>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 26 }}>
                <button type="button" className="btn btn-primary" onClick={() => router.push(`/account/orders/${activeOrder._id}`)}>View order <Icon name="arrow" size={18} className="arr" /></button>
                <button type="button" className="btn btn-outline" onClick={() => router.push('/shop')}>Continue shopping</button>
              </div>
            </div>

            <aside className="card panel-pad" style={{ background: 'rgb(var(--brand-50))' }}>
              <p className="eyebrow">What happens next</p>
              <h3 style={{ fontSize: '1.25rem', marginTop: 10 }}>A gentle heads-up</h3>
              <ol className="next-steps">
                <li><span>1</span><div><strong>Payment verified</strong><p className="muted">We confirm every payment before preparing your order.</p></div></li>
                <li><span>2</span><div><strong>Packed with care</strong><p className="muted">Your little one&apos;s essentials are packed and checked.</p></div></li>
                <li><span>3</span><div><strong>On its way</strong><p className="muted">Track every update from your order page.</p></div></li>
              </ol>
            </aside>
          </div>
        </div>
      </div>
    );
  }

  if (stage === 'failed' && activeOrder) {
    return (
      <div>
        <PageHero
          breadcrumb={[{ label: 'Home', href: '/' }, { label: 'Checkout' }, { label: 'Payment' }]}
          eyebrow="Payment incomplete"
          title="Let's try that again."
          lead="Your payment didn't go through, so no money was taken and any reserved items have been released."
        >
          <div className="checkout-steps" aria-label="Checkout progress">
            <span className="checkout-step done"><Icon name="check" size={15} /> Bag</span>
            <span className="checkout-step-line" />
            <span className="checkout-step done"><Icon name="check" size={15} /> Details</span>
            <span className="checkout-step-line" />
            <span className="checkout-step active">Payment</span>
          </div>
        </PageHero>
        <div className="wrap" style={{ paddingTop: 36, paddingBottom: 80 }}>
          <div className="card panel-pad" style={{ maxWidth: 680, margin: '0 auto' }}>
            <span className="empty-icon" style={{ background: '#ffe6ec', color: 'var(--rose)' }}><Icon name="clock" size={28} /></span>
            <h2 style={{ fontSize: '1.55rem', marginTop: 16 }}>Payment didn&apos;t complete</h2>
            <p className="muted" style={{ marginTop: 8 }}>
              {payError || 'Your payment could not be confirmed. You can try again securely; your items will be reserved once more.'}
            </p>
            {err && <p className="notice notice--error" style={{ marginTop: 14 }}>{err}</p>}
            <div className="summary-rows" style={{ marginTop: 20 }}>
              <div><span className="muted">Order</span><strong>{activeOrder.orderNumber}</strong></div>
              <div><span className="muted">Amount</span><strong>{formatINR(activeOrder.grandTotal)}</strong></div>
              <div><span className="muted">Status</span><StatusBadge value={activeOrder.paymentStatus} /></div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 26 }}>
              <button type="button" className="btn btn-primary" onClick={handleRetry} disabled={placing || verifying}>
                {placing || verifying ? <><span className="spinner" /> Preparing…</> : <>Try payment again <Icon name="arrow" size={18} className="arr" /></>}
              </button>
              <button type="button" className="btn btn-outline" onClick={() => router.push(`/account/orders/${activeOrder._id}`)}>View order</button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHero
        breadcrumb={[{ label: 'Home', href: '/' }, { label: 'Your bag', href: '/cart' }, { label: 'Checkout' }]}
        eyebrow="Final step"
        title="Checkout."
        lead="Confirm your delivery details and pay securely to place your order."
      >
        <div className="checkout-steps" aria-label="Checkout progress">
          <Link href="/cart" className="checkout-step done"><Icon name="check" size={15} /> Bag</Link>
          <span className="checkout-step-line" />
          <span className="checkout-step active">2 <span style={{ marginLeft: 6 }}>Delivery details</span></span>
          <span className="checkout-step-line" />
          <span className="checkout-step">3 <span style={{ marginLeft: 6 }}>Payment</span></span>
        </div>
      </PageHero>

      <div className="wrap" style={{ paddingTop: 32, paddingBottom: 80 }}>
        {err && <p className="notice notice--error" style={{ marginBottom: 18 }}>{err}</p>}

        {!cart?.items?.length ? (
          <div className="card">
            <EmptyState
              icon="bag"
              title="Nothing to check out yet"
              description="Add a few babycare essentials to your bag first, then come back here."
              action={<Link href="/shop" className="btn btn-primary">Go to shop <Icon name="arrow" size={18} /></Link>}
            />
          </div>
        ) : (
          <form onSubmit={placeOrder} className="checkout-layout">
            <div className="checkout-main">
              <section className="card panel-pad">
                <div className="panel-head" style={{ marginBottom: 18 }}>
                  <div>
                    <p className="eyebrow">Where should we send it?</p>
                    <h2 style={{ fontSize: '1.4rem', marginTop: 6 }}>Delivery details</h2>
                  </div>
                  <Icon name="truck" size={22} />
                </div>
                {savedAddresses.length > 0 && (
                  <div style={{ marginBottom: 18 }}>
                    <span className="label">Use a saved address</span>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {savedAddresses.map((a: any) => (
                        <button key={a._id} type="button" className="btn btn-outline btn-sm"
                          onClick={() => setAddr(current => ({
                            ...current, fullName: a.fullName || current.fullName, phone: a.phone || current.phone,
                            line1: a.line1 || '', line2: a.line2 || '', city: a.city || '',
                            state: a.state || '', pincode: a.pincode || '', country: a.country || 'India',
                          }))}>
                          {a.label || 'Address'}: {a.line1}, {a.city}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="form-grid cols-2">
                  <div><label className="label" htmlFor="co-name">Full name</label><input id="co-name" className="input" value={addr.fullName} onChange={e=>setAddr({...addr, fullName:e.target.value})} required /></div>
                  <div><label className="label" htmlFor="co-email">Email</label><input id="co-email" className="input" type="email" value={addr.email} onChange={e=>setAddr({...addr, email:e.target.value})} required /></div>
                  <div><label className="label" htmlFor="co-phone">Mobile number</label><input id="co-phone" className="input" value={addr.phone} onChange={e=>setAddr({...addr, phone:e.target.value})} required /></div>
                  <div><label className="label" htmlFor="co-country">Country</label><input id="co-country" className="input" value={addr.country} onChange={e=>setAddr({...addr, country:e.target.value})} required /></div>
                  <div className="span-2"><label className="label" htmlFor="co-line1">Address line 1</label><input id="co-line1" className="input" value={addr.line1} onChange={e=>setAddr({...addr, line1:e.target.value})} placeholder="House / flat no., street, area" required /></div>
                  <div className="span-2"><label className="label" htmlFor="co-line2">Address line 2 (optional)</label><input id="co-line2" className="input" value={addr.line2} onChange={e=>setAddr({...addr, line2:e.target.value})} placeholder="Landmark, apartment, floor" /></div>
                  <div><label className="label" htmlFor="co-city">City</label><input id="co-city" className="input" value={addr.city} onChange={e=>setAddr({...addr, city:e.target.value})} required /></div>
                  <div><label className="label" htmlFor="co-state">State</label><input id="co-state" className="input" value={addr.state} onChange={e=>setAddr({...addr, state:e.target.value})} required /></div>
                  <div><label className="label" htmlFor="co-pin">PIN code</label><input id="co-pin" className="input" value={addr.pincode} pattern={addr.country.toLowerCase() === 'india' ? '[0-9]{6}' : undefined} title={addr.country.toLowerCase() === 'india' ? 'Enter a 6-digit Indian PIN code' : 'Enter your postal code'} onChange={e=>setAddr({...addr, pincode:e.target.value})} required /></div>
                </div>
              </section>

              <section className="card panel-pad">
                <div className="panel-head" style={{ marginBottom: 14 }}>
                  <div>
                    <p className="eyebrow">Payment method</p>
                    <h2 style={{ fontSize: '1.4rem', marginTop: 6 }}>Secure payment</h2>
                  </div>
                  <Icon name="shield" size={22} />
                </div>
                {!paymentsEnabled && (
                  <p className="notice notice--warning" style={{ marginBottom: 14, fontSize: '.86rem' }}>
                    Online payments are temporarily unavailable. Your bag is saved; please check back shortly before placing your order.
                  </p>
                )}
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14, padding: 16, borderRadius: 16, border: '1.5px solid rgb(var(--brand-200))', background: 'rgb(var(--brand-50))' }}>
                  <input type="radio" checked readOnly style={{ marginTop: 5, width: 18, height: 18, accentColor: 'var(--primary)' }} />
                  <div style={{ flex: 1 }}>
                    <strong>Pay online securely</strong>
                    <p className="muted" style={{ fontSize: '.87rem', marginTop: 6 }}>
                      UPI, cards, net banking and wallets accepted. Your payment is verified before we confirm your order — no details are stored by ShishuVan.
                    </p>
                  </div>
                </div>
              </section>

              <GiftOptions cart={cart} guest={!user} onCartChange={(next) => {
                if (user) setCart(next);
                else {
                  writeGuestExtras({ giftWrap: next.giftWrap, customMessage: next.customMessage });
                  setCart((current: any) => ({ ...current, ...next }));
                }
              }} />

              <button type="submit" className="btn btn-primary btn-lg" disabled={placing || verifying || !paymentsEnabled}>
                {placing || verifying ? <><span className="spinner" /> {verifying ? 'Confirming payment…' : 'Preparing payment…'}</> : !paymentsEnabled
                  ? 'Payments temporarily unavailable'
                  : user
                    ? <>Pay {formatINR(cart.grandTotal)} <Icon name="arrow" size={18} className="arr" /></>
                    : <>Sign in to continue <Icon name="arrow" size={18} className="arr" /></>}
              </button>
            </div>

            <aside className="card panel-pad" style={{ position: 'sticky', top: 96, alignSelf: 'start' }}>
              <p className="eyebrow">Invoice preview</p>
              <h2 style={{ fontSize: '1.4rem', marginTop: 6, marginBottom: 18 }}>Your order</h2>
              <div className="invoice-items">
                {cart.items.map((item: any) => (
                  <div key={item._id} className="invoice-item">
                    <div>
                      <p style={{ fontWeight: 700, fontSize: '.9rem' }}>{item.product.name}</p>
                      <p className="muted" style={{ fontSize: '.78rem', marginTop: 3 }}>Age: {item.variant.ageGroupLabel} · SKU: {item.variant.sku}</p>
                      {item.variant.attributes?.length > 0 && <p className="muted" style={{ fontSize: '.78rem' }}>{item.variant.attributes.map((attribute: any) => `${attribute.key}: ${attribute.value}`).join(' · ')}</p>}
                      <p className="muted" style={{ fontSize: '.78rem' }}>Qty: {item.quantity} × {formatINR(item.unitPrice)}</p>
                    </div>
                    <strong style={{ fontSize: '.9rem', whiteSpace: 'nowrap' }}>{formatINR(item.lineTotal)}</strong>
                  </div>
                ))}
              </div>
              <div className="summary-rows" style={{ marginTop: 18 }}>
                <div><span className="muted">Subtotal</span><span>{formatINR(cart.subtotal)}</span></div>
                <div><span className="muted">Automatic discounts</span><span className="amount-save">-{formatINR(cart.discountTotal)}</span></div>
                <div><span className="muted">Coupon ({cart.couponCode || 'none'})</span><span className="amount-save">-{formatINR(cart.couponDiscount)}</span></div>
                <div><span className="muted">Shipping</span><span>{cart.shippingCharge === 0 ? <span className="badge badge-success">Free</span> : formatINR(cart.shippingCharge)}</span></div>
                {cart.giftWrapCharge > 0 && <div><span className="muted">Gift wrap</span><span>{formatINR(cart.giftWrapCharge)}</span></div>}
                {cart.customMessageCharge > 0 && <div><span className="muted">Custom message</span><span>{formatINR(cart.customMessageCharge)}</span></div>}
              </div>
              <div className="summary-total"><span>Final payable</span><span>{formatINR(cart.grandTotal)}</span></div>
              <p className="subtle" style={{ marginTop: 14, fontSize: '.76rem' }}>* Prices, shipping and discounts are calculated by the server using the same rules for guests and signed-in shoppers; stock and totals are revalidated when you place the order.</p>
              <p className="subtle" style={{ marginTop: 8, fontSize: '.76rem' }}>
                By continuing you agree to our <Link href="/policies/shipping">Shipping</Link>,{' '}
                <Link href="/policies/returns">Returns &amp; refunds</Link> and{' '}
                <Link href="/policies/privacy">Privacy</Link> policies.
              </p>
            </aside>
          </form>
        )}
      </div>

      {stage === 'dialog' && intent && activeOrder && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Complete your payment">
          <div className="modal" style={{ textAlign: 'center' }}>
            <span className="empty-icon" style={{ margin: '0 auto' }}><Icon name="shield" size={28} /></span>
            <h2>Complete your payment</h2>
            <p>Confirm payment of <strong style={{ color: 'var(--ink)' }}>{formatINR(activeOrder.grandTotal)}</strong> for order {activeOrder.orderNumber}.</p>
            {payError && <p className="notice notice--error" style={{ marginTop: 14, textAlign: 'left' }}>{payError}</p>}
            <div className="modal-actions" style={{ justifyContent: 'center' }}>
              <button type="button" className="btn btn-primary" onClick={simulateSuccess} disabled={verifying}>
                {verifying ? <><span className="spinner" /> Confirming…</> : <>Complete payment <Icon name="check" size={17} /></>}
              </button>
              <button type="button" className="btn btn-outline" onClick={() => markFailed(activeOrder)} disabled={verifying}>
                Payment failed
              </button>
            </div>
            <p className="subtle" style={{ fontSize: '.75rem', marginTop: 16 }}>Your payment is verified securely before your order is confirmed.</p>
          </div>
        </div>
      )}
    </div>
  );
}
