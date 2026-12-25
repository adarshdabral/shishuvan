'use client';
import { useEffect, useState } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { api, formatINR } from '@/lib/api';
import { EmptyState, Icon } from '@/components/ui';

export default function AdminDiscountsPage() {
  const [coupons, setCoupons] = useState<any[]>([]);
  const [discounts, setDiscounts] = useState<any[]>([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [couponForm, setCouponForm] = useState<any>({ code:'', description:'', type:'percentage', value:10, minOrderValue:0, maxDiscountAmount:'', usageLimit:'', perCustomerLimit:'', isActive:true });
  const [discountForm, setDiscountForm] = useState<any>({ name:'', description:'', type:'percentage', value:10, isActive:true, priority:0 });

  const load = async () => {
    const [c, d] = await Promise.all([api('/admin/coupons'), api('/admin/discounts')]);
    setCoupons(c.coupons || []); setDiscounts(d.discounts || []);
  };
  useEffect(() => { load().catch((e:any)=>setErr(e.message)); }, []);

  const createCoupon = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setMsg('');
    try {
      await api('/admin/coupons', { method:'POST', json: { ...couponForm, value:Number(couponForm.value), minOrderValue:Number(couponForm.minOrderValue||0), maxDiscountAmount: couponForm.maxDiscountAmount===''?null:Number(couponForm.maxDiscountAmount), usageLimit: couponForm.usageLimit===''?null:Number(couponForm.usageLimit), perCustomerLimit: couponForm.perCustomerLimit===''?null:Number(couponForm.perCustomerLimit) } });
      setMsg('Coupon created.'); setCouponForm({ code:'', description:'', type:'percentage', value:10, minOrderValue:0, maxDiscountAmount:'', usageLimit:'', perCustomerLimit:'', isActive:true }); load();
    } catch(e:any){ setErr(e.message); }
  };
  const deleteCoupon = async (id:string) => { await api(`/admin/coupons/${id}`, { method:'DELETE' }); load(); };
  const toggleCoupon = async (c:any) => { await api(`/admin/coupons/${c._id}`, { method:'PUT', json:{ isActive: !c.isActive } }); load(); };

  const createDiscount = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setMsg('');
    try { await api('/admin/discounts', { method:'POST', json: { ...discountForm, value:Number(discountForm.value), priority:Number(discountForm.priority||0) } }); setMsg('Discount created.'); setDiscountForm({ name:'', description:'', type:'percentage', value:10, isActive:true, priority:0 }); load(); }
    catch(e:any){ setErr(e.message); }
  };
  const deleteDiscount = async (id:string) => { await api(`/admin/discounts/${id}`, { method:'DELETE' }); load(); };
  const toggleDiscount = async (d:any) => { await api(`/admin/discounts/${d._id}`, { method:'PUT', json:{ isActive: !d.isActive } }); load(); };

  return (
    <AdminShell title="Discounts & Coupons">
      {msg && <p className="notice notice--success">{msg}</p>}
      {err && <p className="notice notice--error">{err}</p>}

      <section className="panel">
        <div className="panel-head"><div><p className="eyebrow">Code-based offers</p><h2 style={{ marginTop: 6 }}>Coupon codes</h2></div><Icon name="tag" size={20} /></div>
        <form onSubmit={createCoupon} className="form-grid cols-3">
          <div><label className="label" htmlFor="cp-code">Code</label><input id="cp-code" className="input" value={couponForm.code} onChange={e=>setCouponForm({...couponForm, code:e.target.value})} required /></div>
          <div><label className="label" htmlFor="cp-type">Type</label><select id="cp-type" className="select" value={couponForm.type} onChange={e=>setCouponForm({...couponForm, type:e.target.value})}><option value="percentage">Percentage</option><option value="fixed">Fixed amount</option></select></div>
          <div><label className="label" htmlFor="cp-value">Value</label><input id="cp-value" className="input" type="number" value={couponForm.value} onChange={e=>setCouponForm({...couponForm, value:e.target.value})} required /></div>
          <div><label className="label" htmlFor="cp-min">Min order value</label><input id="cp-min" className="input" type="number" value={couponForm.minOrderValue} onChange={e=>setCouponForm({...couponForm, minOrderValue:e.target.value})} /></div>
          <div><label className="label" htmlFor="cp-max">Max discount (optional)</label><input id="cp-max" className="input" type="number" value={couponForm.maxDiscountAmount} onChange={e=>setCouponForm({...couponForm, maxDiscountAmount:e.target.value})} /></div>
          <div><label className="label" htmlFor="cp-usage">Usage limit (optional)</label><input id="cp-usage" className="input" type="number" value={couponForm.usageLimit} onChange={e=>setCouponForm({...couponForm, usageLimit:e.target.value})} /></div>
          <div><label className="label" htmlFor="cp-per">Per-customer limit (optional)</label><input id="cp-per" className="input" type="number" value={couponForm.perCustomerLimit} onChange={e=>setCouponForm({...couponForm, perCustomerLimit:e.target.value})} /></div>
          <div className="span-2"><label className="label" htmlFor="cp-desc">Description</label><input id="cp-desc" className="input" value={couponForm.description} onChange={e=>setCouponForm({...couponForm, description:e.target.value})} /></div>
          <div className="span-3"><button className="btn btn-primary" type="submit">Create coupon</button></div>
        </form>
        <div style={{ marginTop: 24 }}>
          {coupons.length === 0 ? (
            <EmptyState icon="tag" title="No coupons yet" description="Create a code above to give parents a little extra joy." />
          ) : (
            <div className="table-scroll">
              <table className="admin-table">
                <thead><tr><th>Code</th><th>Type</th><th>Value</th><th>Min order</th><th>Used</th><th>Active</th><th>Actions</th></tr></thead>
                <tbody>
                  {coupons.map((c:any)=>(
                    <tr key={c._id}>
                      <td><span className="badge badge-brand" style={{ fontSize: '.82rem' }}>{c.code}</span></td>
                      <td className="muted" style={{ textTransform: 'capitalize' }}>{c.type}</td>
                      <td style={{ fontWeight: 600 }}>{c.type==='percentage'?`${c.value}%`:formatINR(c.value)}</td>
                      <td className="muted">{formatINR(c.minOrderValue||0)}</td>
                      <td>{c.usedCount || 0}</td>
                      <td><span className={`badge ${c.isActive ? 'badge-success' : 'badge-muted'}`}>{c.isActive?'Active':'Inactive'}</span></td>
                      <td><div className="inline-actions"><button onClick={()=>toggleCoupon(c)}>{c.isActive?'Deactivate':'Activate'}</button><button className="danger" onClick={()=>deleteCoupon(c._id)}>Delete</button></div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <div><p className="eyebrow">Applied automatically</p><h2 style={{ marginTop: 6 }}>Automatic discounts</h2><p>Applied automatically when active and applicable. Variant-level discounted price also acts as an automatic discount.</p></div>
          <Icon name="sparkle" size={20} />
        </div>
        <form onSubmit={createDiscount} className="form-grid cols-3">
          <div><label className="label" htmlFor="dc-name">Name</label><input id="dc-name" className="input" value={discountForm.name} onChange={e=>setDiscountForm({...discountForm, name:e.target.value})} required /></div>
          <div><label className="label" htmlFor="dc-type">Type</label><select id="dc-type" className="select" value={discountForm.type} onChange={e=>setDiscountForm({...discountForm, type:e.target.value})}><option value="percentage">Percentage</option><option value="fixed">Fixed amount</option></select></div>
          <div><label className="label" htmlFor="dc-value">Value</label><input id="dc-value" className="input" type="number" value={discountForm.value} onChange={e=>setDiscountForm({...discountForm, value:e.target.value})} required /></div>
          <div className="span-2"><label className="label" htmlFor="dc-desc">Description</label><input id="dc-desc" className="input" value={discountForm.description} onChange={e=>setDiscountForm({...discountForm, description:e.target.value})} /></div>
          <div><label className="label" htmlFor="dc-priority">Priority</label><input id="dc-priority" className="input" type="number" value={discountForm.priority} onChange={e=>setDiscountForm({...discountForm, priority:e.target.value})} /></div>
          <div className="span-3"><button className="btn btn-primary" type="submit">Create discount</button></div>
        </form>
        <div style={{ marginTop: 24 }}>
          {discounts.length === 0 ? (
            <EmptyState icon="sparkle" title="No automatic discounts yet" description="Add a storewide offer above." />
          ) : (
            <div className="table-scroll">
              <table className="admin-table">
                <thead><tr><th>Name</th><th>Type</th><th>Value</th><th>Active</th><th>Actions</th></tr></thead>
                <tbody>
                  {discounts.map((d:any)=>(
                    <tr key={d._id}>
                      <td style={{ fontWeight: 600 }}>{d.name}</td>
                      <td className="muted" style={{ textTransform: 'capitalize' }}>{d.type}</td>
                      <td style={{ fontWeight: 600 }}>{d.type==='percentage'?`${d.value}%`:formatINR(d.value)}</td>
                      <td><span className={`badge ${d.isActive ? 'badge-success' : 'badge-muted'}`}>{d.isActive?'Active':'Inactive'}</span></td>
                      <td><div className="inline-actions"><button onClick={()=>toggleDiscount(d)}>{d.isActive?'Deactivate':'Activate'}</button><button className="danger" onClick={()=>deleteDiscount(d._id)}>Delete</button></div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </AdminShell>
  );
}
