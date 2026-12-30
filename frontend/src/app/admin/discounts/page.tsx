'use client';
import { useEffect, useState } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { api, formatINR } from '@/lib/api';
import { EmptyState, Icon } from '@/components/ui';

const emptyCoupon = () => ({
  code: '', description: '', type: 'percentage', value: 10, minOrderValue: 0,
  maxDiscountAmount: '', usageLimit: '', perCustomerLimit: '', startsAt: '', endsAt: '',
  applicableCategories: [] as string[], applicableProducts: [] as string[], isActive: true,
});
const emptyDiscount = () => ({
  name: '', description: '', type: 'percentage', value: 10, priority: 0,
  minOrderValue: 0, maxDiscountAmount: '', startsAt: '', endsAt: '',
  applicableCategories: [] as string[], applicableProducts: [] as string[], applicableAgeGroups: [] as string[], isActive: true,
});
const AGE_GROUPS = ['0–3M', '3–6M', '6–9M', '6–12M', '9–12M', '12–18M', '18–24M', '1–2Y', '2–3Y', '3–5Y'];
const toDateInput = (v: any) => v ? new Date(v).toISOString().slice(0, 16) : '';

export default function AdminDiscountsPage() {
  const [coupons, setCoupons] = useState<any[]>([]);
  const [discounts, setDiscounts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [couponForm, setCouponForm] = useState<any>(emptyCoupon());
  const [discountForm, setDiscountForm] = useState<any>(emptyDiscount());
  const [editingCoupon, setEditingCoupon] = useState<string | null>(null);
  const [editingDiscount, setEditingDiscount] = useState<string | null>(null);
  const [stats, setStats] = useState<any>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = async () => {
    const [c, d, cat, p] = await Promise.all([
      api('/admin/coupons'), api('/admin/discounts'), api('/admin/categories'), api('/admin/products?limit=100'),
    ]);
    setCoupons(c.coupons || []); setDiscounts(d.discounts || []);
    setCategories(cat.categories || []); setProducts(p.products || []);
  };
  useEffect(() => { load().catch((e:any)=>setErr(e.message)); }, []);

  const normalize = (form: any) => ({
    ...form,
    value: Number(form.value),
    minOrderValue: Number(form.minOrderValue || 0),
    maxDiscountAmount: form.maxDiscountAmount === '' ? null : Number(form.maxDiscountAmount),
    usageLimit: form.usageLimit === '' ? null : Number(form.usageLimit),
    perCustomerLimit: form.perCustomerLimit === '' ? null : Number(form.perCustomerLimit),
    priority: Number(form.priority || 0),
    startsAt: form.startsAt || null,
    endsAt: form.endsAt || null,
  });

  const saveCoupon = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setMsg('');
    try {
      const payload = normalize(couponForm);
      if (editingCoupon) await api(`/admin/coupons/${editingCoupon}`, { method: 'PUT', json: payload });
      else await api('/admin/coupons', { method: 'POST', json: payload });
      setMsg(editingCoupon ? 'Coupon updated.' : 'Coupon created.');
      setCouponForm(emptyCoupon()); setEditingCoupon(null); load();
    } catch (e: any) { setErr(e.message); }
  };
  const saveDiscount = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setMsg('');
    try {
      const payload = normalize(discountForm);
      if (editingDiscount) await api(`/admin/discounts/${editingDiscount}`, { method: 'PUT', json: payload });
      else await api('/admin/discounts', { method: 'POST', json: payload });
      setMsg(editingDiscount ? 'Discount updated.' : 'Discount created.');
      setDiscountForm(emptyDiscount()); setEditingDiscount(null); load();
    } catch (e: any) { setErr(e.message); }
  };
  const delCoupon = async (c: any) => {
    if (!confirm(`Permanently delete coupon ${c.code}?`)) return;
    setErr(''); setMsg('');
    try { await api(`/admin/coupons/${c._id}`, { method: 'DELETE' }); setMsg('Coupon deleted.'); load(); }
    catch (e: any) { setErr(e.message); }
  };
  const delDiscount = async (d: any) => {
    if (!confirm(`Permanently delete automatic discount "${d.name}"?`)) return;
    setErr(''); setMsg('');
    try { await api(`/admin/discounts/${d._id}`, { method: 'DELETE' }); setMsg('Discount deleted.'); load(); }
    catch (e: any) { setErr(e.message); }
  };
  const toggleCoupon = async (c: any) => { await api(`/admin/coupons/${c._id}`, { method: 'PUT', json: { isActive: !c.isActive } }); load(); };
  const toggleDiscount = async (d: any) => { await api(`/admin/discounts/${d._id}`, { method: 'PUT', json: { isActive: !d.isActive } }); load(); };
  const editCoupon = (c: any) => {
    setEditingCoupon(c._id); setEditingDiscount(null);
    setCouponForm({
      ...c,
      maxDiscountAmount: c.maxDiscountAmount ?? '', usageLimit: c.usageLimit ?? '', perCustomerLimit: c.perCustomerLimit ?? '',
      startsAt: toDateInput(c.startsAt), endsAt: toDateInput(c.endsAt),
      applicableCategories: (c.applicableCategories || []).map(String),
      applicableProducts: (c.applicableProducts || []).map(String),
    });
  };
  const editDiscount = (d: any) => {
    setEditingDiscount(d._id); setEditingCoupon(null);
    setDiscountForm({
      ...d, maxDiscountAmount: d.maxDiscountAmount ?? '',
      startsAt: toDateInput(d.startsAt), endsAt: toDateInput(d.endsAt),
      applicableCategories: (d.applicableCategories || []).map(String),
      applicableProducts: (d.applicableProducts || []).map(String),
    });
  };
  const showStats = async (c: any) => {
    try { setStats({ code: c.code, ...(await api(`/admin/coupons/${c._id}/stats`)) }); }
    catch (e: any) { setErr(e.message); }
  };
  const toggleArray = (form: any, setter: any, field: string, value: string) =>
    setter({ ...form, [field]: form[field].includes(value) ? form[field].filter((v: string) => v !== value) : [...form[field], value] });

  return (
    <AdminShell title="Discounts & Coupons">
      {msg && <p className="notice notice--success">{msg}</p>}
      {err && <p className="notice notice--error">{err}</p>}

      <section className="panel">
        <div className="panel-head"><div><p className="eyebrow">Code-based offers</p><h2 style={{ marginTop: 6 }}>{editingCoupon ? 'Edit coupon' : 'Coupon codes'}</h2></div><Icon name="tag" size={20} /></div>
        <form onSubmit={saveCoupon} className="form-grid cols-3">
          <div><label className="label" htmlFor="cp-code">Code</label><input id="cp-code" className="input" value={couponForm.code} onChange={e=>setCouponForm({...couponForm, code:e.target.value})} required /></div>
          <div><label className="label" htmlFor="cp-type">Type</label><select id="cp-type" className="select" value={couponForm.type} onChange={e=>setCouponForm({...couponForm, type:e.target.value})}><option value="percentage">Percentage</option><option value="fixed">Fixed amount</option></select></div>
          <div><label className="label" htmlFor="cp-value">Value {couponForm.type === 'percentage' ? '(%)' : '(₹)'}</label><input id="cp-value" className="input" type="number" min={0} max={couponForm.type === 'percentage' ? 100 : undefined} value={couponForm.value} onChange={e=>setCouponForm({...couponForm, value:e.target.value})} required /></div>
          <div><label className="label" htmlFor="cp-min">Min order value</label><input id="cp-min" className="input" type="number" min={0} value={couponForm.minOrderValue} onChange={e=>setCouponForm({...couponForm, minOrderValue:e.target.value})} /></div>
          <div><label className="label" htmlFor="cp-max">Max discount (optional)</label><input id="cp-max" className="input" type="number" min={0} value={couponForm.maxDiscountAmount} onChange={e=>setCouponForm({...couponForm, maxDiscountAmount:e.target.value})} /></div>
          <div><label className="label" htmlFor="cp-usage">Usage limit (optional)</label><input id="cp-usage" className="input" type="number" min={1} value={couponForm.usageLimit} onChange={e=>setCouponForm({...couponForm, usageLimit:e.target.value})} /></div>
          <div><label className="label" htmlFor="cp-per">Per-customer limit (optional)</label><input id="cp-per" className="input" type="number" min={1} value={couponForm.perCustomerLimit} onChange={e=>setCouponForm({...couponForm, perCustomerLimit:e.target.value})} /></div>
          <div><label className="label" htmlFor="cp-start">Starts at (optional)</label><input id="cp-start" className="input" type="datetime-local" value={couponForm.startsAt} onChange={e=>setCouponForm({...couponForm, startsAt:e.target.value})} /></div>
          <div><label className="label" htmlFor="cp-end">Ends at (optional)</label><input id="cp-end" className="input" type="datetime-local" value={couponForm.endsAt} onChange={e=>setCouponForm({...couponForm, endsAt:e.target.value})} /></div>
          <div className="span-3"><span className="label">Applicable categories (none = all)</span><div className="admin-stack" style={{ gap: 6, flexDirection: 'row', flexWrap: 'wrap' }}>
            {categories.map((c: any) => <label key={c._id} className="admin-check"><input type="checkbox" checked={couponForm.applicableCategories.includes(c._id)} onChange={() => toggleArray(couponForm, setCouponForm, 'applicableCategories', c._id)} /> {c.name}</label>)}
          </div></div>
          <div className="span-3"><span className="label">Applicable products (none = all)</span><div className="admin-stack" style={{ gap: 6, flexDirection: 'row', flexWrap: 'wrap', maxHeight: 120, overflowY: 'auto' }}>
            {products.map((p: any) => <label key={p._id} className="admin-check"><input type="checkbox" checked={couponForm.applicableProducts.includes(p._id)} onChange={() => toggleArray(couponForm, setCouponForm, 'applicableProducts', p._id)} /> {p.name}</label>)}
          </div></div>
          <div className="span-2"><label className="label" htmlFor="cp-desc">Description</label><input id="cp-desc" className="input" value={couponForm.description} onChange={e=>setCouponForm({...couponForm, description:e.target.value})} /></div>
          <div className="span-2" style={{ display: 'flex', alignItems: 'end', gap: 12 }}>
            <label className="admin-check"><input type="checkbox" checked={couponForm.isActive} onChange={e=>setCouponForm({...couponForm, isActive:e.target.checked})} /> Active</label>
            <button className="btn btn-primary" type="submit">{editingCoupon ? 'Save coupon' : 'Create coupon'}</button>
            {editingCoupon && <button type="button" className="btn btn-outline" onClick={() => { setEditingCoupon(null); setCouponForm(emptyCoupon()); }}>Cancel edit</button>}
          </div>
        </form>
        <div style={{ marginTop: 24 }}>
          {coupons.length === 0 ? <EmptyState icon="tag" title="No coupons yet" description="Create a code above to give parents a little extra joy." /> : (
            <div className="table-scroll"><table className="admin-table">
              <thead><tr><th>Code</th><th>Type</th><th>Value</th><th>Min order</th><th>Window</th><th>Scope</th><th>Used</th><th>Active</th><th>Actions</th></tr></thead>
              <tbody>{coupons.map((c:any)=>(
                <tr key={c._id}>
                  <td><span className="badge badge-brand" style={{ fontSize: '.82rem' }}>{c.code}</span></td>
                  <td className="muted" style={{ textTransform: 'capitalize' }}>{c.type}</td>
                  <td style={{ fontWeight: 600 }}>{c.type==='percentage'?`${c.value}%`:formatINR(c.value)}</td>
                  <td className="muted">{formatINR(c.minOrderValue||0)}</td>
                  <td className="muted" style={{ fontSize: '.78rem' }}>{c.startsAt || c.endsAt ? `${c.startsAt ? new Date(c.startsAt).toLocaleDateString() : 'Now'} → ${c.endsAt ? new Date(c.endsAt).toLocaleDateString() : 'Open'}` : 'Always'}</td>
                  <td className="muted" style={{ fontSize: '.78rem' }}>{(c.applicableCategories?.length || 0) + (c.applicableProducts?.length || 0) ? `${c.applicableCategories?.length || 0} cat / ${c.applicableProducts?.length || 0} prod` : 'All'}</td>
                  <td>{c.usedCount || 0}</td>
                  <td><span className={`badge ${c.isActive ? 'badge-success' : 'badge-muted'}`}>{c.isActive?'Active':'Inactive'}</span></td>
                  <td><div className="inline-actions">
                    <button onClick={()=>toggleCoupon(c)}>{c.isActive?'Deactivate':'Activate'}</button>
                    <button onClick={()=>editCoupon(c)}>Edit</button>
                    <button onClick={()=>showStats(c)}>Usage</button>
                    <button className="danger" onClick={()=>delCoupon(c)}>Delete</button>
                  </div></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <div><p className="eyebrow">Applied automatically</p><h2 style={{ marginTop: 6 }}>{editingDiscount ? 'Edit automatic discount' : 'Automatic discounts'}</h2><p>Applied automatically when active and applicable. Variant-level discounted price also acts as an automatic discount.</p></div>
          <Icon name="sparkle" size={20} />
        </div>
        <form onSubmit={saveDiscount} className="form-grid cols-3">
          <div><label className="label" htmlFor="dc-name">Name</label><input id="dc-name" className="input" value={discountForm.name} onChange={e=>setDiscountForm({...discountForm, name:e.target.value})} required /></div>
          <div><label className="label" htmlFor="dc-type">Type</label><select id="dc-type" className="select" value={discountForm.type} onChange={e=>setDiscountForm({...discountForm, type:e.target.value})}><option value="percentage">Percentage</option><option value="fixed">Fixed amount</option></select></div>
          <div><label className="label" htmlFor="dc-value">Value {discountForm.type === 'percentage' ? '(%)' : '(₹)'}</label><input id="dc-value" className="input" type="number" min={0} max={discountForm.type === 'percentage' ? 100 : undefined} value={discountForm.value} onChange={e=>setDiscountForm({...discountForm, value:e.target.value})} required /></div>
          <div><label className="label" htmlFor="dc-min">Min order value</label><input id="dc-min" className="input" type="number" min={0} value={discountForm.minOrderValue} onChange={e=>setDiscountForm({...discountForm, minOrderValue:e.target.value})} /></div>
          <div><label className="label" htmlFor="dc-max">Max discount (optional)</label><input id="dc-max" className="input" type="number" min={0} value={discountForm.maxDiscountAmount} onChange={e=>setDiscountForm({...discountForm, maxDiscountAmount:e.target.value})} /></div>
          <div><label className="label" htmlFor="dc-priority">Priority</label><input id="dc-priority" className="input" type="number" value={discountForm.priority} onChange={e=>setDiscountForm({...discountForm, priority:e.target.value})} /></div>
          <div><label className="label" htmlFor="dc-start">Starts at (optional)</label><input id="dc-start" className="input" type="datetime-local" value={discountForm.startsAt} onChange={e=>setDiscountForm({...discountForm, startsAt:e.target.value})} /></div>
          <div><label className="label" htmlFor="dc-end">Ends at (optional)</label><input id="dc-end" className="input" type="datetime-local" value={discountForm.endsAt} onChange={e=>setDiscountForm({...discountForm, endsAt:e.target.value})} /></div>
          <div className="span-2"><label className="label" htmlFor="dc-desc">Description</label><input id="dc-desc" className="input" value={discountForm.description} onChange={e=>setDiscountForm({...discountForm, description:e.target.value})} /></div>
          <div className="span-3"><span className="label">Applicable categories (none = all)</span><div className="admin-stack" style={{ gap: 6, flexDirection: 'row', flexWrap: 'wrap' }}>
            {categories.map((c: any) => <label key={c._id} className="admin-check"><input type="checkbox" checked={discountForm.applicableCategories.includes(c._id)} onChange={() => toggleArray(discountForm, setDiscountForm, 'applicableCategories', c._id)} /> {c.name}</label>)}
          </div></div>
          <div className="span-3"><span className="label">Applicable age groups (none = all)</span><div className="admin-stack" style={{ gap: 6, flexDirection: 'row', flexWrap: 'wrap' }}>
            {AGE_GROUPS.map((a) => <label key={a} className="admin-check"><input type="checkbox" checked={discountForm.applicableAgeGroups.includes(a)} onChange={() => toggleArray(discountForm, setDiscountForm, 'applicableAgeGroups', a)} /> {a}</label>)}
          </div></div>
          <div className="span-3"><span className="label">Applicable products (none = all)</span><div className="admin-stack" style={{ gap: 6, flexDirection: 'row', flexWrap: 'wrap', maxHeight: 120, overflowY: 'auto' }}>
            {products.map((p: any) => <label key={p._id} className="admin-check"><input type="checkbox" checked={discountForm.applicableProducts.includes(p._id)} onChange={() => toggleArray(discountForm, setDiscountForm, 'applicableProducts', p._id)} /> {p.name}</label>)}
          </div></div>
          <div className="span-3" style={{ display: 'flex', alignItems: 'end', gap: 12 }}>
            <label className="admin-check"><input type="checkbox" checked={discountForm.isActive} onChange={e=>setDiscountForm({...discountForm, isActive:e.target.checked})} /> Active</label>
            <button className="btn btn-primary" type="submit">{editingDiscount ? 'Save discount' : 'Create discount'}</button>
            {editingDiscount && <button type="button" className="btn btn-outline" onClick={() => { setEditingDiscount(null); setDiscountForm(emptyDiscount()); }}>Cancel edit</button>}
          </div>
        </form>
        <div style={{ marginTop: 24 }}>
          {discounts.length === 0 ? <EmptyState icon="sparkle" title="No automatic discounts yet" description="Add a storewide offer above." /> : (
            <div className="table-scroll"><table className="admin-table">
              <thead><tr><th>Name</th><th>Type</th><th>Value</th><th>Window</th><th>Scope</th><th>Active</th><th>Actions</th></tr></thead>
              <tbody>{discounts.map((d:any)=>(
                <tr key={d._id}>
                  <td style={{ fontWeight: 600 }}>{d.name}</td>
                  <td className="muted" style={{ textTransform: 'capitalize' }}>{d.type}</td>
                  <td style={{ fontWeight: 600 }}>{d.type==='percentage'?`${d.value}%`:formatINR(d.value)}</td>
                  <td className="muted" style={{ fontSize: '.78rem' }}>{d.startsAt || d.endsAt ? `${d.startsAt ? new Date(d.startsAt).toLocaleDateString() : 'Now'} → ${d.endsAt ? new Date(d.endsAt).toLocaleDateString() : 'Open'}` : 'Always'}</td>
                  <td className="muted" style={{ fontSize: '.78rem' }}>{[d.applicableCategories?.length, d.applicableProducts?.length, d.applicableAgeGroups?.length].some(Boolean) ? `${d.applicableCategories?.length || 0} cat · ${d.applicableProducts?.length || 0} prod · ${d.applicableAgeGroups?.length || 0} ages` : 'All'}</td>
                  <td><span className={`badge ${d.isActive ? 'badge-success' : 'badge-muted'}`}>{d.isActive?'Active':'Inactive'}</span></td>
                  <td><div className="inline-actions">
                    <button onClick={()=>toggleDiscount(d)}>{d.isActive?'Deactivate':'Activate'}</button>
                    <button onClick={()=>editDiscount(d)}>Edit</button>
                    <button className="danger" onClick={()=>delDiscount(d)}>Delete</button>
                  </div></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </div>
      </section>

      {stats && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={`${stats.code} usage`} onClick={() => setStats(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <p className="eyebrow">Coupon usage</p><h2>{stats.code}</h2>
            <p style={{ marginTop: 8 }}><strong>{stats.count}</strong> redemptions · <strong>{formatINR(stats.totalDiscount)}</strong> total discount</p>
            {stats.redemptions?.length > 0 && (
              <div className="table-scroll" style={{ marginTop: 14, maxHeight: 260, overflowY: 'auto' }}>
                <table className="admin-table" style={{ fontSize: '.8rem' }}>
                  <thead><tr><th>Order</th><th>Customer</th><th>Discount</th><th>Date</th></tr></thead>
                  <tbody>{stats.redemptions.map((r: any) => (
                    <tr key={r._id}><td>{r.order?.orderNumber || '—'}</td><td>{r.user?.name || '—'}</td><td>{formatINR(r.discountAmount)}</td><td>{new Date(r.createdAt).toLocaleDateString()}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            )}
            <div className="modal-actions"><button className="btn btn-outline" onClick={() => setStats(null)}>Close</button></div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
