'use client';
import { useEffect, useState } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { api, formatINR } from '@/lib/api';
import Link from 'next/link';
import { EmptyState, Icon, LoadingState } from '@/components/ui';

export default function AdminOverviewPage() {
  const [data, setData] = useState<any>(null);
  const [period, setPeriod] = useState('last30');
  const [notifications, setNotifications] = useState<any>({ notifications: [], unreadCount: 0 });
  const [err, setErr] = useState('');

  const load = async () => {
    try {
      const [d, n] = await Promise.all([
        api(`/admin/dashboard?period=${period}`),
        api('/admin/notifications')
      ]);
      setData(d);
      setNotifications(n);
    } catch (e: any) { setErr(e.message); }
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [period]);

  const k = data?.kpis || {};
  const cards = [
    { label: 'Total revenue (paid)', value: formatINR(k.totalRevenue || 0) },
    { label: 'Total orders', value: k.totalOrders || 0 },
    { label: 'Avg order value', value: formatINR(k.avgOrderValue || 0) },
    { label: 'Products sold', value: k.productsSold || 0 },
    { label: 'Pending/active orders', value: k.pendingOrders || 0 },
    { label: 'Delivered orders', value: k.deliveredOrders || 0 },
    { label: 'Cancelled orders', value: k.cancelledOrders || 0 },
    { label: 'Refunded amount', value: formatINR(k.refundedAmount || 0) },
    { label: 'Active products', value: k.totalActiveProducts || 0 },
    { label: 'Total stock', value: k.totalStock || 0 },
    { label: 'Inactive products', value: k.inactiveProducts || 0 },
    { label: 'Total variants', value: k.totalVariants || 0 },
    { label: 'Low stock variants', value: k.lowStockVariants || 0 },
    { label: 'Out of stock variants', value: k.outOfStockVariants || 0 },
    { label: 'Total customers', value: k.totalCustomers || 0 },
    { label: 'New customers (30d)', value: k.newCustomers || 0 },
    { label: 'Returning customers', value: k.returningCustomers || 0 },
    { label: 'Repeat purchase rate', value: `${k.repeatPurchaseRate || 0}%` },
    { label: 'Avg customer order value', value: formatINR(k.avgCustomerOrderValue || 0) },
  ];

  const markRead = async (id: string) => { await api(`/admin/notifications/${id}/read`, { method: 'PATCH' }); load(); };
  const markAll = async () => { await api('/admin/notifications/read-all', { method: 'PATCH' }); load(); };

  return (
    <AdminShell title="Overview">
      {err && <p className="notice notice--error">{err}</p>}
      <div className="panel">
        <div className="panel-head" style={{ marginBottom: 0 }}>
          <div>
            <p className="eyebrow">Performance snapshot</p>
            <p style={{ fontSize: '.88rem', marginTop: 4 }}>Choose a reporting window and refresh the numbers below.</p>
          </div>
          <div className="admin-toolbar">
            <label className="muted" htmlFor="dash-period" style={{ fontSize: '.86rem', fontWeight: 600 }}>Period</label>
            <select id="dash-period" className="select" style={{ width: 'auto', minWidth: 160 }} value={period} onChange={e => setPeriod(e.target.value)}>
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="last7">Last 7 days</option>
              <option value="last30">Last 30 days</option>
              <option value="week">This week</option>
              <option value="month">This month</option>
            </select>
            <button className="btn btn-outline" onClick={load}><Icon name="settings" size={16} /> Refresh</button>
          </div>
        </div>
      </div>

      {!data ? <LoadingState label="Gathering store insights…" /> : (
        <div className="admin-stack">
          <section>
            <p className="eyebrow" style={{ marginBottom: 14 }}>The headline numbers</p>
            <div className="admin-kpis">
              {cards.slice(0, 4).map(c => (
                <div key={c.label} className="admin-kpi">
                  <p className="admin-kpi-label">{c.label}</p>
                  <p className="admin-kpi-value">{c.value}</p>
                </div>
              ))}
            </div>
          </section>

          <section>
            <p className="eyebrow" style={{ marginBottom: 14 }}>Operations &amp; catalogue</p>
            <div className="admin-kpis">
              {cards.slice(4).map(c => (
                <div key={c.label} className="admin-kpi" style={{ padding: '14px 16px', borderRadius: 16 }}>
                  <p className="admin-kpi-label">{c.label}</p>
                  <p style={{ fontSize: '1.2rem', fontWeight: 700, marginTop: 6, letterSpacing: '-.02em', color: 'rgb(var(--brand-800))' }}>{c.value}</p>
                </div>
              ))}
            </div>
          </section>

          <div className="admin-two">
            <section className="panel">
              <div className="panel-head">
                <div><p className="eyebrow">Chart</p><h2 style={{ marginTop: 6 }}>Revenue trend (paid orders)</h2></div>
                <Icon name="chart" size={20} />
              </div>
              <div className="admin-stack" style={{ gap: 12 }}>
                {(data?.charts?.revenueTrend || []).slice(-10).map((r: any) => (
                  <div key={r._id} className="kpi-bar">
                    <span className="muted" style={{ width: 86, fontSize: '.82rem' }}>{r._id}</span>
                    <span className="kpi-bar-track"><span className="kpi-bar-fill" style={{ display: 'block', width: `${Math.min(100, (r.revenue / Math.max(1, k.totalRevenue || 1)) * 100 * 3)}%` }} /></span>
                    <strong style={{ width: 96, textAlign: 'right', fontSize: '.84rem' }}>{formatINR(r.revenue)}</strong>
                  </div>
                ))}
                {(!data?.charts?.revenueTrend?.length) && <EmptyState icon="chart" title="No revenue data" description="No paid-order revenue for this period yet." />}
              </div>
            </section>

            <section className="panel">
              <div className="panel-head">
                <div><p className="eyebrow">Breakdown</p><h2 style={{ marginTop: 6 }}>Sales by category</h2></div>
                <Icon name="layers" size={20} />
              </div>
              {(data?.charts?.salesByCategory || []).length ? (
                <div className="summary-rows">
                  {(data?.charts?.salesByCategory || []).map((r: any) => (
                    <div key={r._id || 'uncat'}>
                      <span style={{ fontWeight: 600 }}>{r._id || 'Uncategorized'}</span>
                      <span>{formatINR(r.revenue)} <span className="muted" style={{ fontSize: '.82rem' }}>({r.quantity} units)</span></span>
                    </div>
                  ))}
                </div>
              ) : <EmptyState icon="layers" title="No category sales" description="No category sales data for this period." />}
            </section>
          </div>

          <div className="admin-two">
            <section className="panel">
              <div className="panel-head">
                <div>
                  <p className="eyebrow">Inbox</p>
                  <h2 style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 10 }}>
                    Notifications {notifications.unreadCount > 0 && <span className="badge badge-blush">{notifications.unreadCount} unread</span>}
                  </h2>
                </div>
                {notifications.unreadCount > 0 && <button className="textlink" style={{ background: 'none', border: 0, fontSize: '.84rem' }} onClick={markAll}>Mark all read</button>}
              </div>
              {(notifications.notifications || []).length ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 400, overflow: 'auto' }}>
                  {(notifications.notifications || []).map((n: any) => (
                    <div key={n._id} className={`admin-notif ${n.isRead ? '' : 'unread'}`}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                        <div>
                          <p style={{ fontWeight: 700, fontSize: '.9rem' }}>{n.title}</p>
                          <p className="muted" style={{ fontSize: '.84rem', marginTop: 4 }}>{n.message}</p>
                          <p className="subtle" style={{ fontSize: '.75rem', marginTop: 6 }}>{new Date(n.createdAt).toLocaleString()}</p>
                        </div>
                        {!n.isRead && <button className="textlink" style={{ background: 'none', border: 0, fontSize: '.78rem', whiteSpace: 'nowrap' }} onClick={() => markRead(n._id)}>Mark read</button>}
                      </div>
                      {n.link && <Link href={n.link} className="textlink" style={{ fontSize: '.8rem', marginTop: 8, display: 'inline-block' }}>Open →</Link>}
                    </div>
                  ))}
                </div>
              ) : <EmptyState icon="bell" title="All caught up" description="No notifications yet." />}
            </section>

            <section className="panel">
              <div className="panel-head">
                <div><p className="eyebrow">Stock watch</p><h2 style={{ marginTop: 6 }}>Low stock variants</h2></div>
                <Link href="/admin/inventory" className="btn btn-outline btn-sm">Inventory</Link>
              </div>
              {(data?.lowStockList || []).length ? (
                <div className="summary-rows">
                  {(data?.lowStockList || []).map((v: any) => (
                    <div key={v._id}>
                      <span>{v.product?.name} <span className="subtle" style={{ fontSize: '.78rem' }}>({v.ageGroupLabel} / {v.sku})</span></span>
                      <span className={`badge ${v.stock === 0 ? 'badge-danger' : 'badge-warning'}`}>{v.stock} left</span>
                    </div>
                  ))}
                </div>
              ) : <EmptyState icon="box" title="Stock looks healthy" description="No low-stock variants right now." />}
            </section>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
