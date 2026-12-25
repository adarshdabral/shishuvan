'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, formatINR } from '@/lib/api';
import { Protected } from '@/components/Protected';
import { useAuth } from '@/lib/auth';
import { EmptyState, Icon, PageHero, StarRow, StatusBadge, Toast } from '@/components/ui';

export default function AccountPage() {
  return <Protected role="customer"><AccountInner /></Protected>;
}

function AccountInner() {
  const { user, refresh } = useAuth();
  const [orders, setOrders] = useState<any[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [profile, setProfile] = useState({ name: '', phone: '' });
  const [reviewForm, setReviewForm] = useState({ productId: '', rating: 5, title: '', comment: '' });

  useEffect(() => {
    if (user) setProfile({ name: user.name || '', phone: (user as any).phone || '' });
  }, [user]);
  useEffect(() => {
    api('/orders/my').then(r => setOrders(r.orders || [])).catch(() => {});
    api('/profile/my-reviews').then(r => setReviews(r.reviews || [])).catch(() => {});
  }, []);

  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(''), 3200);
    return () => clearTimeout(t);
  }, [msg]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg(''); setErr('');
    try { await api('/profile/me', { method: 'PUT', json: profile }); await refresh(); setMsg('Profile updated.'); }
    catch (e: any) { setErr(e.message); }
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg(''); setErr('');
    try {
      await api('/profile/reviews', { method: 'POST', json: { ...reviewForm, rating: Number(reviewForm.rating) } });
      setMsg('Review submitted.');
      setReviewForm({ productId: '', rating: 5, title: '', comment: '' });
      const r = await api('/profile/my-reviews'); setReviews(r.reviews || []);
    } catch (e: any) { setErr(e.message); }
  };

  // collect purchased products for review dropdown
  const purchasedProducts = Array.from(new Map(
    orders.flatMap((o: any) => o.items.map((i: any) => [String(i.product), { id: String(i.product), name: i.name }]))
  ).values());

  return (
    <div>
      <PageHero
        breadcrumb={[{ label: 'Home', href: '/' }, { label: 'My account' }]}
        eyebrow="Your space"
        title={`Hello, ${(user?.name || 'friend').split(' ')[0]}.`}
        lead="Manage your profile, follow your orders, and share what you love."
      >
        <div className="account-stats">
          <div className="account-stat"><strong>{orders.length}</strong><span className="muted">Orders placed</span></div>
          <div className="account-stat"><strong>{reviews.length}</strong><span className="muted">Reviews written</span></div>
          <div className="account-stat"><strong>{user?.email || '—'}</strong><span className="muted">Account email</span></div>
        </div>
      </PageHero>

      <div className="wrap" style={{ paddingTop: 32, paddingBottom: 80 }}>
        {msg && <div className="notice notice--success" style={{ marginBottom: 18 }}>{msg}</div>}
        {err && <div className="notice notice--error" style={{ marginBottom: 18 }}>{err}</div>}

        <div className="account-grid">
          <section className="card panel-pad">
            <div className="panel-head" style={{ marginBottom: 18 }}>
              <div><p className="eyebrow">Your details</p><h2 style={{ marginTop: 6, fontSize: '1.35rem' }}>Profile</h2></div>
              <Icon name="user" size={22} />
            </div>
            <form onSubmit={saveProfile} className="form-grid">
              <div><label className="label" htmlFor="acc-name">Name</label><input id="acc-name" className="input" value={profile.name} onChange={e=>setProfile({...profile, name:e.target.value})} /></div>
              <div><label className="label" htmlFor="acc-email">Email</label><input id="acc-email" className="input" value={user?.email || ''} disabled /></div>
              <div><label className="label" htmlFor="acc-phone">Mobile number</label><input id="acc-phone" className="input" value={profile.phone} onChange={e=>setProfile({...profile, phone:e.target.value})} /></div>
              <button className="btn btn-primary" type="submit" style={{ justifySelf: 'start' }}>Save profile <Icon name="check" size={17} /></button>
            </form>
          </section>

          <section className="card panel-pad">
            <div className="panel-head" style={{ marginBottom: 18 }}>
              <div><p className="eyebrow">Share the love</p><h2 style={{ marginTop: 6, fontSize: '1.35rem' }}>Write a review</h2></div>
              <Icon name="star" size={22} />
            </div>
            <p className="muted" style={{ fontSize: '.88rem', marginBottom: 18 }}>Review a product you purchased. Verified purchases are marked automatically.</p>
            <form onSubmit={submitReview} className="form-grid">
              <div>
                <label className="label" htmlFor="rev-product">Product</label>
                <select id="rev-product" className="select" value={reviewForm.productId} onChange={e=>setReviewForm({...reviewForm, productId:e.target.value})} required>
                  <option value="">Select a purchased product</option>
                  {purchasedProducts.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="rev-rating">Rating</label>
                <select id="rev-rating" className="select" value={reviewForm.rating} onChange={e=>setReviewForm({...reviewForm, rating: Number(e.target.value)})}>
                  {[5,4,3,2,1].map(n => <option key={n} value={n}>{n} star{n>1?'s':''}</option>)}
                </select>
              </div>
              <div><label className="label" htmlFor="rev-title">Title (optional)</label><input id="rev-title" className="input" value={reviewForm.title} onChange={e=>setReviewForm({...reviewForm, title:e.target.value})} /></div>
              <div><label className="label" htmlFor="rev-comment">Comment</label><textarea id="rev-comment" className="textarea" value={reviewForm.comment} onChange={e=>setReviewForm({...reviewForm, comment:e.target.value})} required /></div>
              <button className="btn btn-primary" type="submit" style={{ justifySelf: 'start' }}>Submit review <Icon name="arrow" size={17} className="arr" /></button>
            </form>
          </section>
        </div>

        <section className="panel" style={{ marginTop: 28 }}>
          <div className="panel-head">
            <div><p className="eyebrow">Your purchases</p><h2 style={{ marginTop: 6 }}>Order history</h2></div>
            <Link href="/shop" className="btn btn-outline btn-sm">Shop again</Link>
          </div>
          {orders.length === 0 ? (
            <EmptyState icon="package" title="No orders yet" description="When you place your first order, you'll be able to track it right here." action={<Link href="/shop" className="btn btn-primary btn-sm">Explore the shop</Link>} />
          ) : (
            <div className="table-scroll">
              <table className="admin-table">
                <thead><tr>
                  <th>Order</th><th>Date</th><th>Items</th><th>Total</th><th>Payment</th><th>Status</th><th></th>
                </tr></thead>
                <tbody>
                  {orders.map((o: any) => (
                    <tr key={o._id}>
                      <td style={{ fontWeight: 700 }}>{o.orderNumber}</td>
                      <td className="muted">{new Date(o.createdAt).toLocaleDateString()}</td>
                      <td className="muted">{o.items?.length}</td>
                      <td style={{ fontWeight: 600 }}>{formatINR(o.grandTotal)}</td>
                      <td><StatusBadge value={o.paymentStatus} /></td>
                      <td><StatusBadge value={o.fulfillmentStatus} /></td>
                      <td><Link href={`/account/orders/${o._id}`} className="textlink" style={{ whiteSpace: 'nowrap', fontSize: '.85rem' }}>View order →</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel" style={{ marginTop: 28 }}>
          <div className="panel-head"><div><p className="eyebrow">Your words</p><h2 style={{ marginTop: 6 }}>My reviews</h2></div></div>
          {reviews.length === 0 ? (
            <EmptyState icon="star" title="No reviews yet" description="Bought something you love? Leave a note for other parents above." />
          ) : (
            <div className="review-list">
              {reviews.map((r: any) => (
                <article key={r._id} className="review-entry">
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 }}>
                    <div>
                      <p style={{ fontWeight: 700 }}>{r.title || r.product?.name}</p>
                      {r.title && <p className="muted" style={{ fontSize: '.82rem' }}>{r.product?.name}</p>}
                    </div>
                    <StarRow rating={r.rating} />
                  </div>
                  <p className="muted" style={{ fontSize: '.9rem', marginTop: 8 }}>{r.comment}</p>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
      <Toast message={msg} />
    </div>
  );
}
