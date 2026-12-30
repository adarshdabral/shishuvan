'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AdminShell } from '@/components/AdminShell';
import { api, formatINR } from '@/lib/api';
import { EmptyState, Icon, StatusBadge } from '@/components/ui';

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const load = async () => {
    const r = await api(`/admin/orders?q=${encodeURIComponent(q)}&fulfillmentStatus=${encodeURIComponent(status)}&page=${page}&limit=20`);
    setOrders(r.orders || []); setPages(r.pages || 1); setTotal(r.total || 0);
  };
  useEffect(() => { load().catch(()=>{}); /* eslint-disable-next-line */ }, [status, page]);
  return (
    <AdminShell title="Orders">
      <section className="panel">
        <div className="panel-head">
          <div><p className="eyebrow">Find an order</p><h2 style={{ marginTop: 6 }}>Filter orders</h2></div>
          <Icon name="package" size={20} />
        </div>
        <div className="admin-toolbar">
          <input className="input" placeholder="Search order # / name / email" value={q} onChange={e=>setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') load(); }} />
          <select className="select" style={{ width: 'auto', minWidth: 190 }} value={status} onChange={e=>setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {['pending_payment','confirmed','processing','packed','shipped','out_for_delivery','delivered','cancelled','returned'].map(s=><option key={s} value={s}>{s.replace(/_/g,' ')}</option>)}
            <option value="return_requested">Return requested</option>
          </select>
          <button className="btn btn-primary" onClick={() => { setPage(1); load(); }}>Search</button>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head"><div><p className="eyebrow">All orders</p><h2 style={{ marginTop: 6 }}>{total} {total === 1 ? 'order' : 'orders'}</h2></div></div>
        {orders.length === 0 ? (
          <EmptyState icon="package" title="No orders found" description="Try a different search or status filter." />
        ) : (
          <div className="table-scroll">
            <table className="admin-table">
              <thead><tr>
                <th>Order</th><th>Customer</th><th>Date</th><th>Total</th><th>Payment</th><th>Fulfilment</th><th></th>
              </tr></thead>
              <tbody>
                {orders.map((o:any) => (
                  <tr key={o._id}>
                    <td style={{ fontWeight: 700 }}>{o.orderNumber}</td>
                    <td>{o.user?.name || o.shippingAddress?.fullName}<div className="subtle" style={{ fontSize: '.76rem' }}>{o.user?.email}</div></td>
                    <td className="muted">{new Date(o.createdAt).toLocaleDateString()}</td>
                    <td style={{ fontWeight: 600 }}>{formatINR(o.grandTotal)}</td>
                    <td><StatusBadge value={o.paymentStatus} /></td>
                    <td><StatusBadge value={o.fulfillmentStatus} /></td>
                    <td><Link href={`/admin/orders/${o._id}`} className="textlink" style={{ whiteSpace: 'nowrap', fontSize: '.85rem' }}>View →</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pages > 1 && (
          <div className="admin-toolbar" style={{ justifyContent: 'center', marginTop: 16 }}>
            <button type="button" className="btn btn-outline btn-sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>← Previous</button>
            <span className="muted" style={{ fontSize: '.85rem', fontWeight: 600 }}>Page {page} of {pages}</span>
            <button type="button" className="btn btn-outline btn-sm" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>Next →</button>
          </div>
        )}
      </section>
    </AdminShell>
  );
}
