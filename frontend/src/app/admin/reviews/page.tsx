'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AdminShell } from '@/components/AdminShell';
import { api } from '@/lib/api';
import { EmptyState, Icon, StarRow, StatusBadge } from '@/components/ui';

export default function AdminReviewsPage() {
  const [reviews, setReviews] = useState<any[]>([]);
  const [status, setStatus] = useState<'all' | 'pending' | 'approved'>('all');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');

  const load = async () => {
    const params = new URLSearchParams({ page: String(page), limit: '20' });
    if (status === 'pending') params.set('isApproved', 'false');
    else if (status === 'approved') params.set('isApproved', 'true');
    const r = await api(`/admin/reviews?${params}`);
    setReviews(r.reviews || []); setPages(r.pages || 1); setTotal(r.total || 0);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load().catch((e: any) => setErr(e.message)); }, [status, page]);

  const act = async (id: string, action: 'approve' | 'reject' | 'remove') => {
    setErr(''); setMsg(''); setBusy(id);
    try {
      if (action === 'remove') {
        if (!confirm('Permanently remove this review?')) return;
        await api(`/admin/reviews/${id}`, { method: 'DELETE' });
        setMsg('Review removed.');
      } else {
        await api(`/admin/reviews/${id}/moderate`, {
          method: 'PUT', json: { isApproved: action === 'approve' },
        });
        setMsg(action === 'approve' ? 'Review approved and published.' : 'Review rejected and hidden.');
      }
      await load();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(''); }
  };

  return (
    <AdminShell title="Product Reviews">
      {msg && <p className="notice notice--success">{msg}</p>}
      {err && <p className="notice notice--error">{err}</p>}

      <section className="panel">
        <div className="panel-head" style={{ flexWrap: 'wrap', gap: 12 }}>
          <div>
            <p className="eyebrow">Moderation</p>
            <h2 style={{ marginTop: 6 }}>Product feedback</h2>
            <p className="muted" style={{ fontSize: '.84rem' }}>Approve, reject or remove reviews tied to individual products. Product ratings update automatically.</p>
          </div>
          <div className="inline-actions">
            {(['all', 'pending', 'approved'] as const).map(s => (
              <button key={s} type="button" className={status === s ? 'active' : ''} onClick={() => { setStatus(s); setPage(1); }}
                style={{ textTransform: 'capitalize', ...(status === s ? { background: 'var(--ink)', color: '#fff' } : {}) }}>
                {s}
              </button>
            ))}
          </div>
        </div>

        {reviews.length === 0 ? (
          <EmptyState icon="star" title="No reviews in this view" description="Customer reviews submitted on product pages will appear here." />
        ) : (
          <div className="admin-stack" style={{ gap: 14 }}>
            {reviews.map((r: any) => (
              <article key={r._id} className="review-row">
                <div className="review-main">
                  <div className="review-head">
                    <strong>{r.product?.name || 'Product'}</strong>
                    <StatusBadge value={r.isApproved ? 'approved' : 'pending'} />
                    {r.isVerifiedPurchase && <span className="badge badge-success">Verified purchase</span>}
                  </div>
                  <div className="review-meta">
                    <StarRow rating={r.rating} size={15} />
                    <span>{r.user?.name || 'Customer'}{r.user?.email ? ` (${r.user.email})` : ''}</span>
                    <span className="muted">{new Date(r.createdAt).toLocaleDateString()}</span>
                    {r.product?.slug && <Link href={`/product/${r.product.slug}`} className="textlink" style={{ fontSize: '.8rem' }}>View product →</Link>}
                  </div>
                  {r.title && <p style={{ fontWeight: 600, marginTop: 8 }}>{r.title}</p>}
                  <p className="muted" style={{ fontSize: '.9rem', marginTop: 4 }}>{r.comment}</p>
                </div>
                <div className="inline-actions" style={{ alignSelf: 'flex-start', whiteSpace: 'nowrap' }}>
                  {!r.isApproved && <button type="button" disabled={busy === r._id} onClick={() => act(r._id, 'approve')}>Approve</button>}
                  {r.isApproved && <button type="button" disabled={busy === r._id} onClick={() => act(r._id, 'reject')}>Reject</button>}
                  <button type="button" className="danger" disabled={busy === r._id} onClick={() => act(r._id, 'remove')}>Remove</button>
                </div>
              </article>
            ))}
          </div>
        )}
        {pages > 1 && (
          <div className="admin-toolbar" style={{ justifyContent: 'center', marginTop: 16 }}>
            <span className="muted" style={{ fontSize: '.84rem', fontWeight: 600, marginRight: 'auto' }}>{total} reviews</span>
            <button type="button" className="btn btn-outline btn-sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>← Previous</button>
            <span className="muted" style={{ fontSize: '.85rem', fontWeight: 600 }}>Page {page} of {pages}</span>
            <button type="button" className="btn btn-outline btn-sm" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>Next →</button>
          </div>
        )}
      </section>
      <style jsx>{`
        .review-row { display: flex; justify-content: space-between; gap: 18px; padding: 16px; border: 1px solid var(--line); border-radius: 18px; background: #fff; }
        .review-main { min-width: 0; flex: 1; }
        .review-head { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
        .review-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; margin-top: 6px; font-size: .82rem; color: var(--ink2); }
        @media (max-width: 680px) { .review-row { flex-direction: column; } }
      `}</style>
    </AdminShell>
  );
}
