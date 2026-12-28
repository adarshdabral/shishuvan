'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { api, formatINR } from '@/lib/api';
import { Protected } from '@/components/Protected';
import { Icon, LoadingState, PageHero, StatusBadge } from '@/components/ui';

export default function OrderDetailPage() {
  return <Protected role="customer"><OrderDetailInner /></Protected>;
}

function OrderDetailInner() {
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState('');
  useEffect(() => { api(`/orders/my/${params.id}`).then(setData).catch((e:any)=>setErr(e.message)); }, [params.id]);
  if (err) return <div className="wrap" style={{ paddingBlock: 48 }}><p className="notice notice--error">{err}</p><Link href="/account" className="textlink">Back to account</Link></div>;
  if (!data) return <LoadingState label="Loading your order…" />;
  const { order, payment } = data;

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
        <div className="order-detail-grid">
          <section className="card panel-pad">
            <div className="panel-head" style={{ marginBottom: 16 }}>
              <div><p className="eyebrow">What you ordered</p><h2 style={{ marginTop: 6, fontSize: '1.35rem' }}>Items</h2></div>
              <span className="badge badge-brand">{order.items?.length || 0} items</span>
            </div>
            <div className="invoice-items">
              {order.items.map((item: any, i: number) => (
                <div key={i} className="invoice-item">
                  <div>
                    <p style={{ fontWeight: 700, fontSize: '.94rem' }}>{item.name}</p>
                    <p className="muted" style={{ fontSize: '.8rem', marginTop: 3 }}>Age: {item.ageGroupLabel} · SKU: {item.sku}</p>
                    <p className="muted" style={{ fontSize: '.8rem' }}>Qty: {item.quantity} × {formatINR(item.unitPrice)}</p>
                  </div>
                  <strong style={{ fontSize: '.94rem', whiteSpace: 'nowrap' }}>{formatINR(item.lineTotal)}</strong>
                </div>
              ))}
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
    </div>
  );
}
