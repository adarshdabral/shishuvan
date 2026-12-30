'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { Protected } from '@/components/Protected';
import { EmptyState, Icon, LoadingState, PageHero } from '@/components/ui';

export default function CustomerNotificationsPage() {
  return <Protected role="customer"><NotificationsInner /></Protected>;
}

function NotificationsInner() {
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState('');
  const load = async () => {
    try { setData(await api('/profile/notifications')); }
    catch (e: any) { setErr(e.message); }
  };
  useEffect(() => { load(); }, []);
  const markAll = async () => {
    await api('/profile/notifications/read-all', { method: 'PATCH' });
    load();
  };

  return (
    <div>
      <PageHero
        breadcrumb={[{ label: 'Home', href: '/' }, { label: 'My account', href: '/account' }, { label: 'Notifications' }]}
        eyebrow="Stay in the loop"
        title="Your updates."
        lead="Order confirmations, dispatch updates, payment changes and refund notices appear here."
        actions={data?.unreadCount > 0 ? <button className="btn btn-outline" onClick={markAll}><Icon name="check" size={16} /> Mark all read</button> : undefined}
      />
      <div className="wrap" style={{ paddingTop: 32, paddingBottom: 80, maxWidth: 860 }}>
        {err && <p className="notice notice--error">{err}</p>}
        {!data ? <LoadingState label="Loading updates…" /> : data.notifications.length === 0 ? (
          <div className="card"><EmptyState icon="bell" title="No updates yet" description="When you place an order, status updates will appear here." action={<Link href="/shop" className="btn btn-primary">Explore the shop</Link>} /></div>
        ) : (
          <div className="admin-stack" style={{ gap: 12 }}>
            {data.notifications.map((n: any) => (
              <article key={n._id} className="card panel-pad" style={{ borderLeft: n.readAt ? undefined : '4px solid var(--primary)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <strong>{n.title}</strong>
                  <span className="muted" style={{ fontSize: '.78rem' }}>{new Date(n.createdAt).toLocaleString()}</span>
                </div>
                <p className="muted" style={{ fontSize: '.9rem', marginTop: 6 }}>{n.message}</p>
                {n.link && <Link href={n.link} className="textlink" style={{ fontSize: '.84rem', display: 'inline-block', marginTop: 8 }}>Open →</Link>}
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
