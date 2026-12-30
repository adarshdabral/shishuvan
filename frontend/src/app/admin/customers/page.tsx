'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AdminShell } from '@/components/AdminShell';
import { api, formatINR } from '@/lib/api';
import { EmptyState, Icon } from '@/components/ui';

export default function AdminCustomersPage() {
  const [customers, setCustomers] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const load = async () => {
    const r = await api(`/admin/customers?q=${encodeURIComponent(q)}&page=${page}&limit=20`);
    setCustomers(r.customers || []); setPages(r.pages || 1); setTotal(r.total || 0);
  };
  useEffect(() => { load().catch(()=>{}); /* eslint-disable-next-line */ }, [page]);
  return (
    <AdminShell title="Customers">
      <section className="panel">
        <div className="panel-head">
          <div><p className="eyebrow">Your community</p><h2 style={{ marginTop: 6 }}>Find a customer</h2></div>
          <Icon name="users" size={20} />
        </div>
        <div className="admin-toolbar">
          <input className="input" placeholder="Search name/email/phone" value={q} onChange={e=>setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') load(); }} />
          <button className="btn btn-primary" onClick={() => { setPage(1); load(); }}>Search</button>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head"><div><p className="eyebrow">Directory</p><h2 style={{ marginTop: 6 }}>{total} {total === 1 ? 'customer' : 'customers'}</h2></div></div>
        {customers.length === 0 ? (
          <EmptyState icon="users" title="No customers found" description="Try a different search term." />
        ) : (
          <div className="table-scroll">
            <table className="admin-table">
              <thead><tr>
                <th>Name</th><th>Email</th><th>Phone</th><th>Registered</th><th>Orders</th><th>Total spend</th><th>Last order</th><th></th>
              </tr></thead>
              <tbody>
                {customers.map((c:any) => (
                  <tr key={c._id}>
                    <td style={{ fontWeight: 700 }}>{c.name}</td>
                    <td className="muted">{c.email}</td>
                    <td className="muted">{c.phone || '—'}</td>
                    <td className="muted">{new Date(c.createdAt).toLocaleDateString()}</td>
                    <td>{c.totalOrders}</td>
                    <td style={{ fontWeight: 600 }}>{formatINR(c.totalSpend)}</td>
                    <td className="muted">{c.lastOrderDate ? new Date(c.lastOrderDate).toLocaleDateString() : '—'}</td>
                    <td><Link href={`/admin/customers/${c._id}`} className="textlink" style={{ whiteSpace: 'nowrap', fontSize: '.85rem' }}>View →</Link></td>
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
