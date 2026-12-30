'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { api, formatINR } from '@/lib/api';
import { Protected } from '@/components/Protected';
import { Icon, LoadingState, PageHero, StarRow, StatusBadge } from '@/components/ui';

export default function OrderDetailPage() {
  return <Protected role="customer"><OrderDetailInner /></Protected>;
}

function OrderDetailInner() {
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [activeProductId, setActiveProductId] = useState('');
  const [reviewForm, setReviewForm] = useState({ rating: 5, title: '', comment: '' });
  const [submitting, setSubmitting] = useState(false);
  const [orderActionBusy, setOrderActionBusy] = useState(false);
  const [returnReason, setReturnReason] = useState('');
  const [showReturnForm, setShowReturnForm] = useState(false);

  const load = async () => {
    try { setData(await api(`/orders/my/${params.id}`)); }
    catch (e: any) { setErr(e.message); }
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [params.id]);

  if (err) return <div className="wrap" style={{ paddingBlock: 48 }}><p className="notice notice--error">{err}</p><Link href="/account" className="textlink">Back to account</Link></div>;
  if (!data) return <LoadingState label="Loading your order…" />;
  const { order, payment, reviews = [], refunds = [] } = data;
  const canCancel = ['pending_payment', 'confirmed', 'processing', 'packed'].includes(order.fulfillmentStatus);
  const canRequestReturn = ['shipped', 'out_for_delivery', 'delivered'].includes(order.fulfillmentStatus);

  const cancelOrder = async () => {
    if (!confirm('Cancel this order? Reserved items will be released; any paid amount will be reviewed for a refund.')) return;
    setErr(''); setMsg(''); setOrderActionBusy(true);
    try {
      const res = await api(`/orders/my/${order._id}/cancel`, { method: 'POST', json: {} });
      setData((current: any) => ({ ...current, order: res.order }));
      setMsg('Your order has been cancelled.');
    } catch (e: any) { setErr(e.message); }
    finally { setOrderActionBusy(false); }
  };
  const submitReturn = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setMsg(''); setOrderActionBusy(true);
    try {
      const res = await api(`/orders/my/${order._id}/return-request`, { method: 'POST', json: { reason: returnReason } });
      setData((current: any) => ({ ...current, order: res.order }));
      setShowReturnForm(false); setReturnReason('');
      setMsg('Return request submitted. Our team will follow up.');
    } catch (error: any) { setErr(error.message); }
    finally { setOrderActionBusy(false); }
  };
  const reviewsByProduct = new Map<string, any>(
    reviews.map((r: any) => [String(r.product?._id || r.product), r])
  );
  const canReview = ['paid', 'pending'].includes(order.paymentStatus) && order.fulfillmentStatus !== 'cancelled';

  const openReview = (productId: string) => {
    setMsg(''); setActiveProductId(productId);
    setReviewForm({ rating: 5, title: '', comment: '' });
  };

  const submitReview = async (e: React.FormEvent, productId: string) => {
    e.preventDefault(); setMsg(''); setErr(''); setSubmitting(true);
    try {
      const res = await api('/profile/reviews', {
        method: 'POST',
        json: {
          productId,
          orderId: order._id,
          rating: Number(reviewForm.rating),
          title: reviewForm.title,
          comment: reviewForm.comment,
        },
      });
      setMsg(res.message || 'Thank you! Your review has been submitted.');
      setActiveProductId('');
      await load();
    } catch (error: any) { setErr(error.message || 'Could not submit review'); }
    finally { setSubmitting(false); }
  };

  return (
    <div>
      <PageHero
        breadcrumb={[{ label: 'Home', href: '/' }, { label: 'My account', href: '/account' }, { label: order.orderNumber }]}
        eyebrow="Order details"
        title={`Order ${order.orderNumber}`}
        lead={`Placed on ${new Date(order.createdAt).toLocaleString()}`}
        actions={
          <>
            <button className="btn btn-outline" onClick={() => window.print()}><Icon name="printer" size={17} /> Print invoice</button>
            <Link href="/account" className="btn btn-ghost">Back to account</Link>
          </>
        }
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 20 }}>
          <StatusBadge value={order.paymentStatus} />
          <StatusBadge value={order.fulfillmentStatus} />
        </div>
      </PageHero>

      <div className="wrap" style={{ paddingTop: 32, paddingBottom: 80 }}>
        {msg && <p className="notice notice--success" style={{ marginBottom: 18 }}>{msg}</p>}
        {err && <p className="notice notice--error" style={{ marginBottom: 18 }}>{err}</p>}

        <div className="order-detail-grid">
          <section className="card panel-pad">
            <div className="panel-head" style={{ marginBottom: 16 }}>
              <div>
                <p className="eyebrow">What you ordered</p>
                <h2 style={{ marginTop: 6, fontSize: '1.35rem' }}>Items</h2>
                <p className="muted" style={{ fontSize: '.84rem', marginTop: 4 }}>Rate and review any item from this order below.</p>
              </div>
              <span className="badge badge-brand">{order.items?.length || 0} items</span>
            </div>
            <div className="invoice-items">
              {order.items.map((item: any, i: number) => {
                const productId = String(item.product);
                const review = reviewsByProduct.get(productId);
                const isOpen = activeProductId === productId;
                return (
                  <div key={i} className="invoice-item order-review-item">
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontWeight: 700, fontSize: '.94rem' }}>{item.name}</p>
                      <p className="muted" style={{ fontSize: '.8rem', marginTop: 3 }}>Age: {item.ageGroupLabel} · SKU: {item.sku}</p>
                      <p className="muted" style={{ fontSize: '.8rem' }}>Qty: {item.quantity} × {formatINR(item.unitPrice)}</p>
                      {review ? (
                        <div className="item-review-state">
                          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                            <StarRow rating={review.rating} />
                            <span className="badge badge-success">Reviewed</span>
                            {review.isVerifiedPurchase && <span className="badge badge-brand">Verified purchase</span>}
                            {!review.isApproved && <span className="badge badge-warning">Pending approval</span>}
                          </div>
                          {review.title && <p style={{ fontWeight: 600, marginTop: 6, fontSize: '.86rem' }}>{review.title}</p>}
                          {review.comment && <p className="muted" style={{ fontSize: '.84rem', marginTop: 2 }}>{review.comment}</p>}
                          {review.product?.slug && <Link href={`/product/${review.product.slug}`} className="textlink" style={{ fontSize: '.8rem', marginTop: 6, display: 'inline-block' }}>View product →</Link>}
                        </div>
                      ) : canReview ? (
                        isOpen ? (
                          <form onSubmit={(e) => submitReview(e, productId)} className="item-review-form">
                            <div className="review-rating-stars" role="radiogroup" aria-label={`Rating for ${item.name}`}
                              aria-labelledby="order-review-rating-label"
                              onKeyDown={event => {
                                const keys: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: -5, End: 5 };
                                const change = keys[event.key];
                                if (change === undefined) return;
                                event.preventDefault();
                                const next = Math.max(1, Math.min(5, change === -5 ? 1 : change === 5 ? 5 : reviewForm.rating + change));
                                setReviewForm(current => ({ ...current, rating: next }));
                                event.currentTarget.querySelector<HTMLButtonElement>(`[data-rating="${next}"]`)?.focus();
                              }}>
                              <span id="order-review-rating-label" className="label" style={{ width: '100%', marginBottom: 2 }}>Your rating</span>
                              {[1, 2, 3, 4, 5].map(rating => (
                                <button key={rating} data-rating={rating} type="button" role="radio" aria-checked={reviewForm.rating === rating}
                                  aria-label={`${rating} out of 5 stars`} tabIndex={reviewForm.rating === rating ? 0 : -1}
                                  onClick={() => setReviewForm(current => ({ ...current, rating }))}
                                  className={rating <= reviewForm.rating ? 'selected' : ''}>
                                  <Icon name="star" size={20} fill={rating <= reviewForm.rating} />
                                </button>
                              ))}
                              <span aria-live="polite" style={{ fontSize: '.82rem', fontWeight: 700, marginLeft: 8 }}>{reviewForm.rating}/5</span>
                            </div>
                            <input className="input" aria-label="Review title" placeholder="Title (optional)" value={reviewForm.title}
                              onChange={e => setReviewForm(current => ({ ...current, title: e.target.value }))} />
                            <textarea className="textarea" aria-label="Your review" placeholder="How did your little one like it?" value={reviewForm.comment}
                              onChange={e => setReviewForm(current => ({ ...current, comment: e.target.value }))} required />
                            <div className="inline-actions" style={{ gap: 10 }}>
                              <button className="btn btn-primary btn-sm" type="submit" disabled={submitting}>
                                {submitting ? 'Submitting…' : 'Submit review'}
                              </button>
                              <button type="button" className="btn btn-outline btn-sm" onClick={() => setActiveProductId('')}>Cancel</button>
                            </div>
                          </form>
                        ) : (
                          <button type="button" className="btn btn-outline btn-sm" style={{ marginTop: 10 }}
                            onClick={() => openReview(productId)}>
                            <Icon name="star" size={15} /> Rate &amp; review
                          </button>
                        )
                      ) : (
                        <p className="subtle" style={{ fontSize: '.78rem', marginTop: 6 }}>Reviews are available for completed, non-cancelled orders.</p>
                      )}
                    </div>
                    <strong style={{ fontSize: '.94rem', whiteSpace: 'nowrap' }}>{formatINR(item.lineTotal)}</strong>
                  </div>
                );
              })}
            </div>
            {(order.giftWrap || order.customMessage) && (
              <div className="notice notice--success" style={{ marginTop: 22, flexDirection: 'column', gap: 6 }}>
                {order.giftWrap && <p>Gift wrap included with this order.</p>}
                {order.customMessage && <p>Note: “{order.customMessage}”</p>}
              </div>
            )}
            <div className="summary-rows" style={{ marginTop: 24, maxWidth: 380, marginLeft: 'auto' }}>
              <div><span className="muted">Subtotal</span><span>{formatINR(order.subtotal)}</span></div>
              <div><span className="muted">Discounts</span><span className="amount-save">-{formatINR(order.discountTotal)}</span></div>
              <div><span className="muted">Coupon ({order.couponCode || 'none'})</span><span className="amount-save">-{formatINR(order.couponDiscount)}</span></div>
              <div><span className="muted">Shipping</span><span>{formatINR(order.shippingCharge)}</span></div>
              {!!order.giftWrapCharge && <div><span className="muted">Gift wrap</span><span>{formatINR(order.giftWrapCharge)}</span></div>}
              {!!order.customMessageCharge && <div><span className="muted">Custom message</span><span>{formatINR(order.customMessageCharge)}</span></div>}
            </div>
            <div className="summary-total" style={{ maxWidth: 380, marginLeft: 'auto' }}><span>Total</span><span>{formatINR(order.grandTotal)}</span></div>
          </section>

          <aside className="order-detail-side">
            <div className="card panel-pad">
              <p className="eyebrow">Where it stands</p>
              <h3 style={{ fontSize: '1.2rem', marginTop: 6 }}>Status</h3>
              <div className="status-lines">
                <div><span className="muted">Payment</span><StatusBadge value={order.paymentStatus} /></div>
                <div><span className="muted">Fulfilment</span><StatusBadge value={order.fulfillmentStatus} /></div>
              </div>
              {payment?.status === 'pending' && <p className="notice notice--warning" style={{ marginTop: 14, fontSize: '.82rem' }}>Your payment is still awaiting confirmation. No amount has been confirmed yet.</p>}
              {payment?.status === 'paid' && <p className="notice notice--success" style={{ marginTop: 14, fontSize: '.82rem' }}>Payment verified and confirmed. Your order is being prepared.</p>}
              {order.returnRequestedAt && <p className="notice notice--warning" style={{ marginTop: 12, fontSize: '.82rem' }}>Return requested: {order.returnReason}</p>}
              {canCancel && (
                <button type="button" className="btn btn-outline btn-sm" style={{ marginTop: 14, width: '100%' }} disabled={orderActionBusy} onClick={cancelOrder}>
                  Cancel order
                </button>
              )}
              {canRequestReturn && !showReturnForm && (
                <button type="button" className="btn btn-outline btn-sm" style={{ marginTop: 10, width: '100%' }} onClick={() => setShowReturnForm(true)}>
                  Request a return
                </button>
              )}
              {showReturnForm && (
                <form onSubmit={submitReturn} style={{ marginTop: 14, display: 'grid', gap: 8 }}>
                  <label className="label" htmlFor="return-reason">Why are you returning this order?</label>
                  <textarea id="return-reason" className="textarea" minLength={5} maxLength={500} required value={returnReason} onChange={e => setReturnReason(e.target.value)} placeholder="Tell us what went wrong…" />
                  <div className="inline-actions">
                    <button type="submit" className="btn btn-primary btn-sm" disabled={orderActionBusy}>Submit request</button>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowReturnForm(false)}>Cancel</button>
                  </div>
                </form>
              )}
              {refunds.length > 0 && (
                <div style={{ marginTop: 16, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
                  <p className="eyebrow">Refunds</p>
                  {refunds.map((r: any) => (
                    <p key={r._id} className="muted" style={{ fontSize: '.82rem', marginTop: 6 }}>
                      {formatINR(r.amount)} · {r.type === 'provider' ? 'Payment provider' : 'Offline settlement'} · {new Date(r.createdAt).toLocaleDateString()}
                    </p>
                  ))}
                </div>
              )}
            </div>

            <div className="card panel-pad">
              <p className="eyebrow">Going to</p>
              <h3 style={{ fontSize: '1.2rem', marginTop: 6 }}>Delivery address</h3>
              <address className="address-block">
                <strong>{order.shippingAddress?.fullName}</strong>
                <span>{order.shippingAddress?.line1}</span>
                {order.shippingAddress?.line2 && <span>{order.shippingAddress.line2}</span>}
                <span>{order.shippingAddress?.city}, {order.shippingAddress?.state} {order.shippingAddress?.pincode}</span>
                <span>{order.shippingAddress?.country}</span>
                <span>{order.shippingAddress?.phone}</span>
                <span>{order.shippingAddress?.email}</span>
              </address>
            </div>

            <div className="card panel-pad">
              <p className="eyebrow">Along the way</p>
              <h3 style={{ fontSize: '1.2rem', marginTop: 6 }}>Order timeline</h3>
              <ol className="timeline">
                {(order.statusHistory || []).map((h: any, i: number) => (
                  <li key={i}>
                    <span className="timeline-dot" />
                    <p className="capitalize" style={{ fontWeight: 700, fontSize: '.9rem' }}>{h.status.replace(/_/g,' ')}</p>
                    <p className="subtle" style={{ fontSize: '.78rem' }}>{new Date(h.at).toLocaleString()}</p>
                    {h.note && <p className="muted" style={{ fontSize: '.84rem', marginTop: 4 }}>{h.note}</p>}
                  </li>
                ))}
              </ol>
            </div>
          </aside>
        </div>
      </div>
      <style jsx>{`
        .order-review-item { align-items: flex-start; }
        .item-review-state { margin-top: 10px; padding: 10px 12px; border-radius: 12px; background: rgb(var(--brand-50)); }
        .item-review-form { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; padding: 12px; border-radius: 12px; background: rgb(var(--brand-50)); }
        .review-rating-stars { display: flex; flex-wrap: wrap; align-items: center; gap: 3px; }
        .review-rating-stars button { background: none; border: 0; padding: 2px; cursor: pointer; color: var(--ink3); display: grid; place-items: center; }
        .review-rating-stars button.selected { color: #b7791f; }
      `}</style>
    </div>
  );
}
