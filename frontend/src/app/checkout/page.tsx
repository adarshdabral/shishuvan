'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, formatINR } from '@/lib/api';
import { Protected } from '@/components/Protected';
import { GiftOptions } from '@/components/GiftOptions';
import { useAuth } from '@/lib/auth';
import { EmptyState, Icon, LoadingState, PageHero, StatusBadge } from '@/components/ui';

export default function CheckoutPage() {
  return <Protected role="customer"><CheckoutInner /></Protected>;
}

function CheckoutInner() {
  const { user } = useAuth();
  const router = useRouter();
  const [cart, setCart] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [placing, setPlacing] = useState(false);
  const [err, setErr] = useState('');
  const [result, setResult] = useState<any>(null);
  const [addr, setAddr] = useState({
    fullName: '', phone: '', email: '', line1: '', line2: '', city: '', state: '', pincode: '', country: 'India'
  });

  useEffect(() => {
    if (user) {
      setAddr(a => ({ ...a, fullName: user.name || '', email: user.email || '', phone: (user as any).phone || '' }));
    }
  }, [user]);

  useEffect(() => { (async () => {
    try { const res = await api('/cart'); setCart(res.cart); }
    catch (e: any) { setErr(e.message); }
    finally { setLoading(false); }
  })(); }, []);

  const placeOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(''); setPlacing(true);
    try {
      const res = await api('/orders/checkout', { method: 'POST', json: { shippingAddress: addr, paymentMethod: 'cashfree' } });
      setResult(res);
    } catch (e: any) {
      setErr(e.message || 'Could not place order');
    } finally { setPlacing(false); }
  };

  if (loading) return <LoadingState label="Preparing checkout…" />;

  if (result) {
    return (
      <div>
        <PageHero
          breadcrumb={[{ label: 'Home', href: '/' }, { label: 'Order placed' }]}
          eyebrow="Order created"
          title={`Thank you, ${addr.fullName.split(' ')[0]}!`}
          lead={`Your order ${result.order.orderNumber} has been created. We'll keep you posted as it makes its way to your little one.`}
        >
          <div className="checkout-steps" aria-label="Checkout progress">
            <span className="checkout-step done"><Icon name="check" size={15} /> Bag</span>
            <span className="checkout-step-line" />
            <span className="checkout-step done"><Icon name="check" size={15} /> Details</span>
            <span className="checkout-step-line" />
            <span className="checkout-step active"><Icon name="check" size={15} /> Order created</span>
          </div>
        </PageHero>

        <div className="wrap" style={{ paddingTop: 36, paddingBottom: 80 }}>
          <div className="order-success">
            <div className="card panel-pad">
              <span className="success-mark"><Icon name="check" size={30} /></span>
              <h2 style={{ fontSize: '1.65rem', marginTop: 16 }}>Your order is in.</h2>
              <p className="muted" style={{ marginTop: 6 }}>
                Order <strong style={{ color: 'var(--ink)' }}>{result.order.orderNumber}</strong> · <StatusBadge value={result.order.paymentStatus} /> · <StatusBadge value={result.order.fulfillmentStatus} />
              </p>

              <div className="notice notice--warning" style={{ marginTop: 22 }}>
                <Icon name="clock" size={20} style={{ flexShrink: 0, marginTop: 2 }} />
                <span><strong>Payment status: Pending.</strong> {result.payment?.message}</span>
              </div>

              <div className="summary-rows" style={{ marginTop: 24 }}>
                <div><span className="muted">Total</span><strong>{formatINR(result.order.grandTotal)}</strong></div>
                {!!result.order.giftWrapCharge && <div><span className="muted">Gift wrap</span><span>{formatINR(result.order.giftWrapCharge)}</span></div>}
                {!!result.order.customMessageCharge && <div><span className="muted">Custom message</span><span>{formatINR(result.order.customMessageCharge)}</span></div>}
                <div><span className="muted">Payment</span><span>Pending (Cashfree not enabled)</span></div>
                <div><span className="muted">Order status</span><span className="capitalize">{result.order.fulfillmentStatus.replace(/_/g, ' ')}</span></div>
              </div>

              {(result.order.giftWrap || result.order.customMessage) && (
                <div className="notice notice--success" style={{ marginTop: 18, flexDirection: 'column', gap: 6 }}>
                  {result.order.giftWrap && <p>Gift wrap added to this order.</p>}
                  {result.order.customMessage && <p>Your note: “{result.order.customMessage}”</p>}
                </div>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 26 }}>
                <button type="button" className="btn btn-primary" onClick={() => router.push(`/account/orders/${result.order._id}`)}>View order <Icon name="arrow" size={18} className="arr" /></button>
                <button type="button" className="btn btn-outline" onClick={() => router.push('/shop')}>Continue shopping</button>
              </div>
            </div>

            <aside className="card panel-pad" style={{ background: 'rgb(var(--brand-50))' }}>
              <p className="eyebrow">What happens next</p>
              <h3 style={{ fontSize: '1.25rem', marginTop: 10 }}>A gentle heads-up</h3>
              <ol className="next-steps">
                <li><span>1</span><div><strong>Stock is reserved</strong><p className="muted">Your pending-payment order holds the items for you.</p></div></li>
                <li><span>2</span><div><strong>Admin confirms payment</strong><p className="muted">Online payment is disabled pending merchant KYC; payment is reconciled manually.</p></div></li>
                <li><span>3</span><div><strong>Packed &amp; on its way</strong><p className="muted">Track every update from your order page.</p></div></li>
              </ol>
            </aside>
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
        lead="Confirm your delivery details and place your order."
      >
        <div className="checkout-steps" aria-label="Checkout progress">
          <Link href="/cart" className="checkout-step done"><Icon name="check" size={15} /> Bag</Link>
          <span className="checkout-step-line" />
          <span className="checkout-step active">2 <span style={{ marginLeft: 6 }}>Delivery details</span></span>
          <span className="checkout-step-line" />
          <span className="checkout-step">3 <span style={{ marginLeft: 6 }}>Order created</span></span>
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
                <div className="form-grid cols-2">
                  <div><label className="label" htmlFor="co-name">Full name</label><input id="co-name" className="input" value={addr.fullName} onChange={e=>setAddr({...addr, fullName:e.target.value})} required /></div>
                  <div><label className="label" htmlFor="co-email">Email</label><input id="co-email" className="input" type="email" value={addr.email} onChange={e=>setAddr({...addr, email:e.target.value})} required /></div>
                  <div><label className="label" htmlFor="co-phone">Mobile number</label><input id="co-phone" className="input" value={addr.phone} onChange={e=>setAddr({...addr, phone:e.target.value})} required /></div>
                  <div><label className="label" htmlFor="co-country">Country</label><input id="co-country" className="input" value={addr.country} onChange={e=>setAddr({...addr, country:e.target.value})} required /></div>
                  <div className="span-2"><label className="label" htmlFor="co-line1">Address line 1</label><input id="co-line1" className="input" value={addr.line1} onChange={e=>setAddr({...addr, line1:e.target.value})} placeholder="House / flat no., street, area" required /></div>
                  <div className="span-2"><label className="label" htmlFor="co-line2">Address line 2 (optional)</label><input id="co-line2" className="input" value={addr.line2} onChange={e=>setAddr({...addr, line2:e.target.value})} placeholder="Landmark, apartment, floor" /></div>
                  <div><label className="label" htmlFor="co-city">City</label><input id="co-city" className="input" value={addr.city} onChange={e=>setAddr({...addr, city:e.target.value})} required /></div>
                  <div><label className="label" htmlFor="co-state">State</label><input id="co-state" className="input" value={addr.state} onChange={e=>setAddr({...addr, state:e.target.value})} required /></div>
                  <div><label className="label" htmlFor="co-pin">PIN code</label><input id="co-pin" className="input" value={addr.pincode} onChange={e=>setAddr({...addr, pincode:e.target.value})} required /></div>
                </div>
              </section>

              <section className="card panel-pad">
                <div className="panel-head" style={{ marginBottom: 14 }}>
                  <div>
                    <p className="eyebrow">Payment method</p>
                    <h2 style={{ fontSize: '1.4rem', marginTop: 6 }}>Payment</h2>
                  </div>
                  <Icon name="shield" size={22} />
                </div>
                <div className="payment-locked" style={{ display: 'flex', alignItems: 'flex-start', gap: 14, padding: 16, borderRadius: 16, border: '1.5px dashed rgb(var(--brand-300))', background: 'rgb(var(--brand-50))' }}>
                  <input type="radio" checked readOnly style={{ marginTop: 5, width: 18, height: 18, accentColor: 'var(--primary)' }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                      <strong>Cashfree</strong>
                      <span className="badge badge-warning">Disabled until KYC approval</span>
                    </div>
                    <p className="muted" style={{ fontSize: '.87rem', marginTop: 6 }}>
                      Online payment is not yet available. Cashfree integration is configured in the system architecture but live payments are disabled pending merchant KYC approval. No live transaction will be initiated.
                    </p>
                  </div>
                </div>
              </section>

              <GiftOptions cart={cart} onCartChange={setCart} />

              <button type="submit" className="btn btn-primary btn-lg" disabled={placing}>
                {placing ? <><span className="spinner" /> Placing order…</> : <>Place order (payment pending) <Icon name="arrow" size={18} className="arr" /></>}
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
              <p className="subtle" style={{ marginTop: 14, fontSize: '.76rem' }}>* Final amounts are validated on the server at order placement. Stock is reserved for pending-payment orders and released on eligible cancellation/failure.</p>
            </aside>
          </form>
        )}
      </div>
    </div>
  );
}
