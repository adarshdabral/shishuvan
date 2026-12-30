'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { AdminShell } from '@/components/AdminShell';
import { api, formatINR } from '@/lib/api';
import { Icon, LoadingState, StatusBadge } from '@/components/ui';

const paymentStatuses = ['pending','paid','failed','refund_pending','partially_refunded','refunded'];

export default function AdminOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<any>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('confirmed');
  const [note, setNote] = useState('');
  const [payStatus, setPayStatus] = useState('pending');
  const [payNote, setPayNote] = useState('');
  const [allowed, setAllowed] = useState<string[]>([]);
  const [refundForm, setRefundForm] = useState<any>({ amount: '', type: 'provider', reference: '', reason: '' });

  const load = async () => {
    const [r, transitions] = await Promise.all([
      api(`/admin/orders/${params.id}`),
      api(`/admin/orders/${params.id}/transitions`),
    ]);
    setData(r); setStatus(r.order.fulfillmentStatus); setPayStatus(r.order.paymentStatus);
    setAllowed(transitions.allowed || []);
    if (!refundForm.amount) setRefundForm((f: any) => ({ ...f, amount: String(Math.max(0, r.order.grandTotal - (r.refunds || []).reduce((s: number, x: any) => s + x.amount, 0))) }));
  };
  useEffect(() => { load().catch((e:any)=>setErr(e.message)); /* eslint-disable-next-line */ }, [params.id]);

  const updateStatus = async () => { setErr(''); setMsg(''); try { await api(`/admin/orders/${params.id}/status`, { method:'PATCH', json:{ status, note } }); setMsg('Order status updated.'); load(); } catch(e:any){ setErr(e.message);} };
  const updatePayment = async () => { setErr(''); setMsg(''); try { await api(`/admin/orders/${params.id}/payment`, { method:'PATCH', json:{ status: payStatus, note: payNote } }); setMsg('Payment status updated.'); load(); } catch(e:any){ setErr(e.message);} };
  const submitRefund = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setMsg('');
    try {
      const res = await api(`/admin/orders/${params.id}/refunds`, {
        method: 'POST',
        json: { ...refundForm, amount: Number(refundForm.amount) },
      });
      setMsg(`Refund of ₹${res.refund.amount} recorded (${res.refund.status}).`);
      setRefundForm({ amount: '', type: 'provider', reference: '', reason: '' });
      load();
    } catch (error: any) { setErr(error.message); }
  };

  if (!data) return <AdminShell title="Order"><LoadingState label="Loading order…" /></AdminShell>;
  const { order, refunds = [] } = data;
  const statusOptions = [order.fulfillmentStatus, ...allowed.filter(s => s !== order.fulfillmentStatus)];
  return (
    <AdminShell title={`Order ${order.orderNumber}`}>
      {msg && <p className="notice notice--success">{msg}</p>}
      {err && <p className="notice notice--error">{err}</p>}
      <div className="admin-three">
        <div className="admin-stack">
          <section className="panel">
            <div className="panel-head">
              <div><p className="eyebrow">Order contents</p><h2 style={{ marginTop: 6 }}>Items</h2></div>
              <span className="badge badge-brand">{order.items?.length || 0} items</span>
            </div>
            <div className="invoice-items">
              {order.items.map((item:any, i:number) => (
                <div key={i} className="invoice-item">
                  <div>
                    <p style={{ fontWeight: 700, fontSize: '.92rem' }}>{item.name}</p>
                    <p className="muted" style={{ fontSize: '.8rem', marginTop: 3 }}>Age: {item.ageGroupLabel} · SKU: {item.sku} · Qty: {item.quantity}</p>
                  </div>
                  <strong style={{ fontSize: '.92rem' }}>{formatINR(item.lineTotal)}</strong>
                </div>
              ))}
            </div>
            {(order.giftWrap || order.customMessage) && (
              <div className="notice notice--success" style={{ marginTop: 18, flexDirection: 'column', gap: 6 }}>
                {order.giftWrap && <p>Gift wrap included.</p>}
                {order.customMessage && <p>Note: “{order.customMessage}”</p>}
              </div>
            )}
            <div className="summary-rows" style={{ marginTop: 22, maxWidth: 360, marginLeft: 'auto' }}>
              <div><span className="muted">Subtotal</span><span>{formatINR(order.subtotal)}</span></div>
              <div><span className="muted">Discounts</span><span className="amount-save">-{formatINR(order.discountTotal)}</span></div>
              <div><span className="muted">Coupon ({order.couponCode || 'none'})</span><span className="amount-save">-{formatINR(order.couponDiscount)}</span></div>
              <div><span className="muted">Shipping</span><span>{formatINR(order.shippingCharge)}</span></div>
              {!!order.giftWrapCharge && <div><span className="muted">Gift wrap</span><span>{formatINR(order.giftWrapCharge)}</span></div>}
              {!!order.customMessageCharge && <div><span className="muted">Custom message</span><span>{formatINR(order.customMessageCharge)}</span></div>}
            </div>
            <div className="summary-total" style={{ maxWidth: 360, marginLeft: 'auto' }}><span>Total</span><span>{formatINR(order.grandTotal)}</span></div>
          </section>

          <section className="panel">
            <div className="panel-head" style={{ marginBottom: 14 }}>
              <div><p className="eyebrow">Audit trail</p><h2 style={{ marginTop: 6 }}>Status history</h2></div>
              <Icon name="clock" size={20} />
            </div>
            <ol className="timeline">
              {(order.statusHistory||[]).map((h:any,i:number)=>(
                <li key={i}>
                  <span className="timeline-dot" />
                  <p className="capitalize" style={{ fontWeight: 700, fontSize: '.9rem' }}>{h.status.replace(/_/g,' ')}</p>
                  <p className="subtle" style={{ fontSize: '.78rem' }}>{new Date(h.at).toLocaleString()}</p>
                  {h.note && <p className="muted" style={{ fontSize: '.84rem', marginTop: 4 }}>{h.note}</p>}
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="admin-stack">
          <section className="panel">
            <div className="panel-head" style={{ marginBottom: 12 }}>
              <div><p className="eyebrow">Shipping to</p><h2 style={{ marginTop: 6 }}>Customer / Address</h2></div>
            </div>
            <div className="status-lines" style={{ marginTop: 0, marginBottom: 12 }}>
              <div><span className="muted">Payment</span><StatusBadge value={order.paymentStatus} /></div>
              <div><span className="muted">Fulfilment</span><StatusBadge value={order.fulfillmentStatus} /></div>
            </div>
            <address className="address-block">
              <strong>{order.shippingAddress?.fullName}</strong>
              <span>{order.shippingAddress?.email}</span>
              <span>{order.shippingAddress?.phone}</span>
              <span>{order.shippingAddress?.line1} {order.shippingAddress?.line2}</span>
              <span>{order.shippingAddress?.city}, {order.shippingAddress?.state} {order.shippingAddress?.pincode}</span>
              <span>{order.shippingAddress?.country}</span>
            </address>
          </section>

          <section className="panel">
            <div className="panel-head" style={{ marginBottom: 14 }}>
              <div><p className="eyebrow">Fulfilment control</p><h2 style={{ marginTop: 6 }}>Update status</h2></div>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); updateStatus(); }} className="form-grid">
              <div>
                <label className="label" htmlFor="ord-status">Status</label>
                <select id="ord-status" className="select" value={status} onChange={e=>setStatus(e.target.value)}>
                  {statusOptions.map(s => <option key={s} value={s}>{s.replace(/_/g,' ')}</option>)}
                </select>
                {allowed.length === 0 && <p className="subtle" style={{ fontSize: '.76rem', marginTop: 4 }}>No further status transitions are available from {order.fulfillmentStatus.replace(/_/g, ' ')}.</p>}
              </div>
              <div>
                <label className="label" htmlFor="ord-note">Note (optional)</label>
                <textarea id="ord-note" className="textarea" placeholder="Add a note for the timeline…" value={note} onChange={e=>setNote(e.target.value)} />
              </div>
              <button className="btn btn-primary" type="submit">Update status</button>
            </form>
          </section>

          <section className="panel">
            <div className="panel-head" style={{ marginBottom: 12 }}>
              <div><p className="eyebrow">Manual reconciliation</p><h2 style={{ marginTop: 6 }}>Payment</h2></div>
            </div>
            <p className="muted" style={{ fontSize: '.85rem', marginBottom: 16 }}>
              Current: <strong style={{ color: 'var(--ink)' }}>{order.paymentStatus}</strong>. Online payments are verified automatically with signed confirmation and amount checks. Use manual status updates only for bank-verified reconciliation or refunds.
            </p>
            <form onSubmit={(e) => { e.preventDefault(); updatePayment(); }} className="form-grid">
              <div>
                <label className="label" htmlFor="ord-pay-status">Payment status</label>
                <select id="ord-pay-status" className="select" value={payStatus} onChange={e=>setPayStatus(e.target.value)}>{paymentStatuses.map(s=><option key={s} value={s}>{s.replace(/_/g,' ')}</option>)}</select>
              </div>
              <div>
                <label className="label" htmlFor="ord-pay-note">Payment note</label>
                <textarea id="ord-pay-note" className="textarea" placeholder="Reference / reconciliation note" value={payNote} onChange={e=>setPayNote(e.target.value)} />
              </div>
              <button className="btn btn-outline" type="submit">Update payment status</button>
            </form>
          </section>

          <section className="panel">
            <div className="panel-head" style={{ marginBottom: 12 }}>
              <div><p className="eyebrow">Money back</p><h2 style={{ marginTop: 6 }}>Refunds</h2></div>
              <Icon name="tag" size={20} />
            </div>
            {refunds.length > 0 && (
              <div className="admin-stack" style={{ gap: 8, marginBottom: 14 }}>
                {refunds.map((r: any) => (
                  <p key={r._id} className="muted" style={{ fontSize: '.82rem', margin: 0 }}>
                    <strong>{formatINR(r.amount)}</strong> · {r.type} · {r.status} · {new Date(r.createdAt).toLocaleDateString()}{r.reference ? ` · ${r.reference}` : ''}
                  </p>
                ))}
              </div>
            )}
            <form onSubmit={submitRefund} className="form-grid">
              <div><label className="label" htmlFor="rf-type">Refund channel</label>
                <select id="rf-type" className="select" value={refundForm.type} onChange={e => setRefundForm({ ...refundForm, type: e.target.value })}>
                  <option value="provider">Payment provider (automatic)</option>
                  <option value="offline">Offline settlement (documented)</option>
                </select>
              </div>
              <div><label className="label" htmlFor="rf-amount">Amount (₹)</label><input id="rf-amount" className="input" type="number" min={1} step="0.01" value={refundForm.amount} onChange={e => setRefundForm({ ...refundForm, amount: e.target.value })} required /></div>
              {refundForm.type === 'offline' && (
                <div><label className="label" htmlFor="rf-ref">Settlement reference (UTR / bank ref)</label><input id="rf-ref" className="input" value={refundForm.reference} onChange={e => setRefundForm({ ...refundForm, reference: e.target.value })} required /></div>
              )}
              <div><label className="label" htmlFor="rf-reason">Reason</label><textarea id="rf-reason" className="textarea" minLength={3} value={refundForm.reason} onChange={e => setRefundForm({ ...refundForm, reason: e.target.value })} required /></div>
              <button className="btn btn-outline" type="submit">Issue refund</button>
            </form>
            <p className="subtle" style={{ fontSize: '.76rem', marginTop: 10 }}>Provider refunds are executed via the payment gateway; offline refunds require a settlement reference and are audit logged.</p>
          </section>
        </aside>
      </div>
    </AdminShell>
  );
}
