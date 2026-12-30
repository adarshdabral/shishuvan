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
  const [addresses, setAddresses] = useState<any[]>([]);
  const [addrForm, setAddrForm] = useState<any>({ label: 'Home', fullName: '', phone: '', line1: '', line2: '', city: '', state: '', pincode: '', country: 'India', isDefault: false });
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });

  useEffect(() => {
    if (user) setProfile({ name: user.name || '', phone: (user as any).phone || '' });
  }, [user]);
  const loadAccount = async () => {
    const [o, r, me] = await Promise.all([
      api('/orders/my'), api('/profile/my-reviews'), api('/profile/me'),
    ]);
    setOrders(o.orders || []); setReviews(r.reviews || []); setAddresses(me.user?.addresses || []);
  };
  useEffect(() => { loadAccount().catch(() => {}); }, []);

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

  const saveAddress = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg(''); setErr('');
    try {
      const res = await api('/profile/addresses', { method: 'POST', json: addrForm });
      setAddresses(res.addresses || []);
      setAddrForm({ label: 'Home', fullName: '', phone: '', line1: '', line2: '', city: '', state: '', pincode: '', country: 'India', isDefault: false });
      setMsg('Address saved.');
    } catch (error: any) { setErr(error.message); }
  };
  const removeAddress = async (id: string) => {
    if (!confirm('Remove this saved address?')) return;
    try { const res = await api(`/profile/addresses/${id}`, { method: 'DELETE' }); setAddresses(res.addresses || []); setMsg('Address removed.'); }
    catch (error: any) { setErr(error.message); }
  };
  const setDefaultAddress = async (id: string) => {
    try { const res = await api(`/profile/addresses/${id}`, { method: 'PUT', json: { isDefault: true } }); setAddresses(res.addresses || []); setMsg('Default address updated.'); }
    catch (error: any) { setErr(error.message); }
  };
  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg(''); setErr('');
    try {
      const res = await api('/profile/password', { method: 'PUT', json: pwForm });
      setPwForm({ currentPassword: '', newPassword: '' });
      setMsg(res.message || 'Password changed. Sign in again with your new password.');
    } catch (error: any) { setErr(error.message); }
  };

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

        <section className="panel" style={{ marginTop: 28 }}>
          <div className="panel-head">
            <div><p className="eyebrow">Your words</p><h2 style={{ marginTop: 6 }}>My reviews</h2></div>
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
              <Link href="/wishlist" className="textlink" style={{ fontSize: '.85rem' }}>Saved items</Link>
              <Link href="/account/notifications" className="textlink" style={{ fontSize: '.85rem' }}>Notifications</Link>
              <Link href="#order-history" className="textlink" style={{ fontSize: '.85rem' }}>Review items from your orders →</Link>
            </div>
          </div>
          {reviews.length === 0 ? (
            <EmptyState icon="star" title="No reviews yet" description="Open any order below to rate and review the items you purchased." action={<a href="#order-history" className="btn btn-outline btn-sm">Go to order history</a>} />
          ) : (
            <div className="review-list">
              {reviews.map((r: any) => (
                <article key={r._id} className="review-entry">
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 }}>
                    <div>
                      <p style={{ fontWeight: 700 }}>{r.title || r.product?.name}</p>
                      {r.title && <p className="muted" style={{ fontSize: '.82rem' }}>{r.product?.name}</p>}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <StarRow rating={r.rating} />
                      {!r.isApproved && <span className="badge badge-warning">Pending approval</span>}
                    </div>
                  </div>
                  <p className="muted" style={{ fontSize: '.9rem', marginTop: 8 }}>{r.comment}</p>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="panel" id="order-history" style={{ marginTop: 28 }}>
          <div className="panel-head">
            <div><p className="eyebrow">Your purchases</p><h2 style={{ marginTop: 6 }}>Order history</h2><p className="muted" style={{ fontSize: '.84rem', marginTop: 4 }}>Open an order to rate and review its items.</p></div>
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
                      <td><Link href={`/account/orders/${o._id}`} className="textlink" style={{ whiteSpace: 'nowrap', fontSize: '.85rem' }}>View / review order →</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel" style={{ marginTop: 28 }}>
          <div className="panel-head"><div><p className="eyebrow">Delivery details</p><h2 style={{ marginTop: 6 }}>Saved addresses</h2></div><Icon name="truck" size={20} /></div>
          {addresses.length > 0 && (
            <div className="admin-stack" style={{ gap: 10, marginBottom: 20 }}>
              {addresses.map((a: any) => (
                <div key={a._id} className="review-entry" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <strong>{a.label || 'Address'}{a.isDefault && <span className="badge badge-success" style={{ marginLeft: 8 }}>Default</span>}</strong>
                    <p className="muted" style={{ fontSize: '.86rem', marginTop: 4 }}>{a.fullName} · {a.line1}{a.line2 ? `, ${a.line2}` : ''}, {a.city}, {a.state} {a.pincode}, {a.country}</p>
                  </div>
                  <div className="inline-actions">
                    {!a.isDefault && <button type="button" onClick={() => setDefaultAddress(a._id)}>Make default</button>}
                    <button type="button" className="danger" onClick={() => removeAddress(a._id)}>Remove</button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <form onSubmit={saveAddress} className="form-grid cols-3">
            <div><label className="label" htmlFor="ab-label">Label</label><input id="ab-label" className="input" value={addrForm.label} onChange={e => setAddrForm({ ...addrForm, label: e.target.value })} /></div>
            <div><label className="label" htmlFor="ab-name">Full name</label><input id="ab-name" className="input" value={addrForm.fullName} onChange={e => setAddrForm({ ...addrForm, fullName: e.target.value })} required /></div>
            <div><label className="label" htmlFor="ab-phone">Phone</label><input id="ab-phone" className="input" value={addrForm.phone} onChange={e => setAddrForm({ ...addrForm, phone: e.target.value })} /></div>
            <div className="span-2"><label className="label" htmlFor="ab-line1">Address line 1</label><input id="ab-line1" className="input" value={addrForm.line1} onChange={e => setAddrForm({ ...addrForm, line1: e.target.value })} required /></div>
            <div><label className="label" htmlFor="ab-line2">Address line 2</label><input id="ab-line2" className="input" value={addrForm.line2} onChange={e => setAddrForm({ ...addrForm, line2: e.target.value })} /></div>
            <div><label className="label" htmlFor="ab-city">City</label><input id="ab-city" className="input" value={addrForm.city} onChange={e => setAddrForm({ ...addrForm, city: e.target.value })} required /></div>
            <div><label className="label" htmlFor="ab-state">State</label><input id="ab-state" className="input" value={addrForm.state} onChange={e => setAddrForm({ ...addrForm, state: e.target.value })} required /></div>
            <div><label className="label" htmlFor="ab-pin">PIN / postal code</label><input id="ab-pin" className="input" value={addrForm.pincode} onChange={e => setAddrForm({ ...addrForm, pincode: e.target.value })} required /></div>
            <div className="span-2" style={{ display: 'flex', alignItems: 'end', gap: 16, flexWrap: 'wrap' }}>
              <label className="admin-check"><input type="checkbox" checked={addrForm.isDefault} onChange={e => setAddrForm({ ...addrForm, isDefault: e.target.checked })} /> Set as default</label>
              <button className="btn btn-primary" type="submit">Save address</button>
            </div>
          </form>
        </section>

        <section className="card panel-pad" style={{ marginTop: 28 }}>
          <div className="panel-head" style={{ marginBottom: 18 }}>
            <div><p className="eyebrow">Security</p><h2 style={{ marginTop: 6, fontSize: '1.35rem' }}>Change password</h2></div>
            <Icon name="shield" size={22} />
          </div>
          <form onSubmit={changePassword} className="form-grid">
            <div><label className="label" htmlFor="pw-current">Current password</label><input id="pw-current" type="password" className="input" value={pwForm.currentPassword} onChange={e => setPwForm({ ...pwForm, currentPassword: e.target.value })} required /></div>
            <div><label className="label" htmlFor="pw-new">New password (min 8)</label><input id="pw-new" type="password" minLength={8} className="input" value={pwForm.newPassword} onChange={e => setPwForm({ ...pwForm, newPassword: e.target.value })} required /></div>
            <button className="btn btn-outline" type="submit" style={{ justifySelf: 'start' }}>Update password</button>
          </form>
        </section>

        <section className="card panel-pad" style={{ marginTop: 28 }}>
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
      </div>
      <Toast message={msg} />
    </div>
  );
}
