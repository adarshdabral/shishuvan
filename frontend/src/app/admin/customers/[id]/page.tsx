'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { AdminShell } from '@/components/AdminShell';
import { api, formatINR } from '@/lib/api';
import { EmptyState, LoadingState, StatusBadge } from '@/components/ui';

export default function AdminCustomerDetailPage() {
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<any>(null);
  useEffect(() => { api(`/admin/customers/${params.id}`).then(setData).catch(()=>{}); }, [params.id]);
  if (!data) return <AdminShell title="Customer"><LoadingState label="Loading customer…" /></AdminShell>;
  const { customer, stats, orders } = data;
  return (
    <AdminShell title={customer.name}>
      <div className="admin-two">
        <section className="panel">
          <div className="panel-head" style={{ marginBottom: 14 }}>
            <div><p className="eyebrow">Customer profile</p><h2 style={{ marginTop: 6 }}>Details</h2></div>
            <span className="badge badge-brand" style={{ textTransform: 'capitalize' }}>{stats.segment}</span>
          </div>
          <div className="summary-rows">
            <div><span className="muted">Email</span><span>{customer.email}</span></div>
            <div><span className="muted">Phone</span><span>{customer.phone || '—'}</span></div>
            <div><span className="muted">Registered</span><span>{new Date(customer.createdAt).toLocaleDateString()}</span></div>
            <div><span className="muted">Segment</span><span style={{ textTransform: 'capitalize' }}>{stats.segment}</span></div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head" style={{ marginBottom: 16 }}><div><p className="eyebrow">At a glance</p><h2 style={{ marginTop: 6 }}>Customer stats</h2></div></div>
          <div className="admin-kpis" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))' }}>
            {[
              ['Total orders', stats.totalOrders], ['Total spend', formatINR(stats.totalSpend)], ['Avg order value', formatINR(stats.avgOrderValue)],
              ['First order', stats.firstOrderDate ? new Date(stats.firstOrderDate).toLocaleDateString() : '-'], ['Last order', stats.lastOrderDate ? new Date(stats.lastOrderDate).toLocaleDateString() : '-'], ['Cancellations', stats.cancellations],
            ].map(([label, value]) => (
              <div key={String(label)} className="admin-kpi" style={{ padding: 14 }}>
                <p className="admin-kpi-label">{label}</p>
                <p style={{ fontSize: '1.15rem', fontWeight: 700, marginTop: 6, letterSpacing: '-.02em', color: 'rgb(var(--brand-800))' }}>{value as any}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="panel">
        <div className="panel-head"><div><p className="eyebrow">Purchase history</p><h2 style={{ marginTop: 6 }}>Order history</h2></div></div>
        {orders.length === 0 ? (
          <EmptyState icon="package" title="No orders yet" description="This customer hasn't placed an order." />
        ) : (
          <div className="table-scroll">
            <table className="admin-table">
              <thead><tr><th>Order</th><th>Date</th><th>Total</th><th>Payment</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {orders.map((o:any) => (
                  <tr key={o._id}>
                    <td style={{ fontWeight: 700 }}>{o.orderNumber}</td>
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
      </section>
    </AdminShell>
  );
}
