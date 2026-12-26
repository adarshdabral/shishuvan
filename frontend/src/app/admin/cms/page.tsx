'use client';
import { useEffect, useState } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { api, uploadFile } from '@/lib/api';
import { EmptyState, Icon } from '@/components/ui';

const types = [
  { key: 'carousel', label: 'Carousel images' },
  { key: 'faq', label: 'FAQs' },
  { key: 'testimonial', label: 'Testimonials' },
  { key: 'featured', label: 'Top featured products' },
] as const;

type CmsType = typeof types[number]['key'];

export default function AdminCmsPage() {
  const [type, setType] = useState<CmsType>('carousel');
  const [items, setItems] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [form, setForm] = useState<any>({});
  const [uploading, setUploading] = useState(false);
  const [rowUploading, setRowUploading] = useState<string | null>(null);

  const load = async () => {
    const r = await api(`/admin/cms/${type}`);
    setItems(r.items || []);
    if (type === 'featured') {
      const p = await api('/admin/products?limit=100');
      setProducts(p.products || []);
    }
  };
  useEffect(() => { setForm({}); setErr(''); setMsg(''); load().catch((e:any)=>setErr(e.message)); /* eslint-disable-next-line */ }, [type]);

  const uploadToField = async (file: File | null, onUrl: (url: string) => void) => {
    if (!file) return;
    setErr(''); setUploading(true);
    try {
      const res = await uploadFile('/admin/uploads/image', file);
      onUrl(res.path || res.url);
      setMsg('Image uploaded.');
    } catch (e: any) { setErr(e.message || 'Upload failed'); }
    finally { setUploading(false); }
  };

  const uploadRowImage = async (itemId: string, file: File | null, field: string) => {
    if (!file) return;
    setErr(''); setRowUploading(itemId + field);
    try {
      const res = await uploadFile('/admin/uploads/image', file);
      setItems((prev) => prev.map(x => x._id === itemId ? { ...x, [field]: res.path || res.url } : x));
      setMsg('Image uploaded. Click Save to persist.');
    } catch (e: any) { setErr(e.message || 'Upload failed'); }
    finally { setRowUploading(null); }
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setMsg('');
    try { await api(`/admin/cms/${type}`, { method:'POST', json: form }); setForm({}); setMsg('Created.'); load(); }
    catch(e:any){ setErr(e.message); }
  };
  // Only send whitelisted fields: strict server validation rejects _id, timestamps
  // and populated relations. Featured items send product as an id string.
  const save = async (item:any) => {
    const allowed = ['title','subtitle','imageUrl','ctaText','ctaLink','question','answer','customerName','message','rating','avatarUrl','sortOrder','isActive'];
    const payload: any = {};
    for (const key of allowed) if (item[key] !== undefined) payload[key] = item[key];
    if (item.product !== undefined) payload.product = typeof item.product === 'object' ? item.product?._id : item.product;
    setErr(''); setMsg('');
    try { await api(`/admin/cms/${type}/${item._id}`, { method:'PUT', json:payload }); setMsg('Saved.'); load(); }
    catch(e:any){ setErr(e.message); }
  };
  const del = async (id:string) => { if(!confirm('Delete item?')) return; await api(`/admin/cms/${type}/${id}`, { method:'DELETE' }); load(); };

  return (
    <AdminShell title="Content (CMS)">
      {msg && <p className="notice notice--success">{msg}</p>}
      {err && <p className="notice notice--error">{err}</p>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        {types.map(t => <button key={t.key} type="button" className={`chip soft ${type===t.key?'active':''}`} onClick={()=>setType(t.key)}>{t.label}</button>)}
      </div>

      <section className="panel">
        <div className="panel-head"><div><p className="eyebrow">New entry</p><h2 style={{ marginTop: 6 }}>Add {types.find(t=>t.key===type)?.label}</h2></div><Icon name="image" size={20} /></div>
        <form onSubmit={create} className="form-grid cols-2">
          {type === 'carousel' && <>
            <div><label className="label" htmlFor="cms-title">Title</label><input id="cms-title" className="input" value={form.title||''} onChange={e=>setForm({...form,title:e.target.value})} /></div>
            <div><label className="label" htmlFor="cms-subtitle">Subtitle</label><input id="cms-subtitle" className="input" value={form.subtitle||''} onChange={e=>setForm({...form,subtitle:e.target.value})} /></div>
            <div className="span-2">
              <label className="label" htmlFor="cms-image">Image (upload or URL)</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <input id="cms-image" className="input" style={{ flex: 1, minWidth: 220 }} value={form.imageUrl||''} onChange={e=>setForm({...form,imageUrl:e.target.value})} placeholder="https://... or upload" required />
                <label className="admin-upload">
                  {uploading ? 'Uploading…' : 'Upload image'}
                  <input type="file" accept="image/*" disabled={uploading}
                    onChange={e=>uploadToField(e.target.files?.[0] || null, (url)=>setForm((f:any)=>({...f,imageUrl:url})))} />
                </label>
              </div>
              {form.imageUrl && <img src={form.imageUrl} alt="Preview" className="preview-thumb" />}
            </div>
            <div><label className="label" htmlFor="cms-cta-text">CTA text</label><input id="cms-cta-text" className="input" value={form.ctaText||''} onChange={e=>setForm({...form,ctaText:e.target.value})} /></div>
            <div><label className="label" htmlFor="cms-cta-link">CTA link</label><input id="cms-cta-link" className="input" value={form.ctaLink||''} onChange={e=>setForm({...form,ctaLink:e.target.value})} /></div>
          </>}
          {type === 'faq' && <>
            <div className="span-2"><label className="label" htmlFor="cms-q">Question</label><input id="cms-q" className="input" value={form.question||''} onChange={e=>setForm({...form,question:e.target.value})} required /></div>
            <div className="span-2"><label className="label" htmlFor="cms-a">Answer</label><textarea id="cms-a" className="textarea" value={form.answer||''} onChange={e=>setForm({...form,answer:e.target.value})} required /></div>
          </>}
          {type === 'testimonial' && <>
            <div><label className="label" htmlFor="cms-cust">Customer name</label><input id="cms-cust" className="input" value={form.customerName||''} onChange={e=>setForm({...form,customerName:e.target.value})} required /></div>
            <div><label className="label" htmlFor="cms-rating">Rating (1-5)</label><input id="cms-rating" className="input" type="number" min={1} max={5} value={form.rating||5} onChange={e=>setForm({...form,rating:Number(e.target.value)})}/></div>
            <div className="span-2"><label className="label" htmlFor="cms-role">Title / role (optional)</label><input id="cms-role" className="input" value={form.title||''} onChange={e=>setForm({...form,title:e.target.value})} placeholder="e.g. Mom of a 6-month-old" /></div>
            <div className="span-2">
              <label className="label" htmlFor="cms-avatar">Avatar image (optional, upload or URL)</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <input id="cms-avatar" className="input" style={{ flex: 1, minWidth: 220 }} value={form.avatarUrl||''} onChange={e=>setForm({...form,avatarUrl:e.target.value})} placeholder="https://... or upload" />
                <label className="admin-upload">
                  {uploading ? 'Uploading…' : 'Upload avatar'}
                  <input type="file" accept="image/*" disabled={uploading}
                    onChange={e=>uploadToField(e.target.files?.[0] || null, (url)=>setForm((f:any)=>({...f,avatarUrl:url})))} />
                </label>
              </div>
            </div>
            <div className="span-2"><label className="label" htmlFor="cms-msg">Message</label><textarea id="cms-msg" className="textarea" value={form.message||''} onChange={e=>setForm({...form,message:e.target.value})} required /></div>
          </>}
          {type === 'featured' && <>
            <div className="span-2"><label className="label" htmlFor="cms-product">Select product</label>
              <select id="cms-product" className="select" value={form.product||''} onChange={e=>setForm({...form,product:e.target.value})} required>
                <option value="">Select a product</option>
                {products.map((p:any)=><option key={p._id} value={p._id}>{p.name}</option>)}
              </select>
            </div>
          </>}
          <div><label className="label" htmlFor="cms-sort">Sort order</label><input id="cms-sort" className="input" type="number" value={form.sortOrder||0} onChange={e=>setForm({...form,sortOrder:Number(e.target.value)})}/></div>
          <div style={{ display: 'flex', alignItems: 'end' }}><label className="admin-check" style={{ paddingBottom: 12 }}><input type="checkbox" checked={form.isActive !== false} onChange={e=>setForm({...form,isActive:e.target.checked})} /> Active</label></div>
          <div className="span-2"><button className="btn btn-primary" type="submit">Add <Icon name="plus" size={16} /></button></div>
        </form>
      </section>

      <section className="panel">
        <div className="panel-head"><div><p className="eyebrow">Manage entries</p><h2 style={{ marginTop: 6 }}>{types.find(t=>t.key===type)?.label}</h2></div><span className="badge badge-brand">{items.length}</span></div>
        {items.length === 0 ? (
          <EmptyState icon="layers" title="No entries yet" description="Add your first item using the form above." />
        ) : (
          <div className="admin-stack" style={{ gap: 14 }}>
            {items.map((item:any) => (
              <div key={item._id} className="cms-row">
                {type === 'carousel' && <div className="form-grid cols-2">
                  <div><label className="label">Title</label><input className="input" value={item.title||''} onChange={e=>setItems(items.map(x=>x._id===item._id?{...x,title:e.target.value}:x))} placeholder="Title" /></div>
                  <div><label className="label">Subtitle</label><input className="input" value={item.subtitle||''} onChange={e=>setItems(items.map(x=>x._id===item._id?{...x,subtitle:e.target.value}:x))} placeholder="Subtitle" /></div>
                  <div className="span-2">
                    <label className="label">Image (upload or URL)</label>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      <input className="input" style={{ flex: 1, minWidth: 200 }} value={item.imageUrl||''} onChange={e=>setItems(items.map(x=>x._id===item._id?{...x,imageUrl:e.target.value}:x))} placeholder="Image URL" />
                      <label className="admin-upload">
                        {rowUploading === item._id+'imageUrl' ? 'Uploading…' : 'Upload'}
                        <input type="file" accept="image/*" disabled={!!rowUploading}
                          onChange={e=>uploadRowImage(item._id, e.target.files?.[0] || null, 'imageUrl')} />
                      </label>
                    </div>
                    {item.imageUrl && <img src={item.imageUrl} alt="Preview" className="preview-thumb" />}
                  </div>
                </div>}
                {type === 'faq' && <div className="form-grid">
                  <div><label className="label">Question</label><input className="input" value={item.question||''} onChange={e=>setItems(items.map(x=>x._id===item._id?{...x,question:e.target.value}:x))} /></div>
                  <div><label className="label">Answer</label><textarea className="textarea" value={item.answer||''} onChange={e=>setItems(items.map(x=>x._id===item._id?{...x,answer:e.target.value}:x))} /></div>
                </div>}
                {type === 'testimonial' && <div className="form-grid cols-2">
                  <div><label className="label">Customer name</label><input className="input" value={item.customerName||''} onChange={e=>setItems(items.map(x=>x._id===item._id?{...x,customerName:e.target.value}:x))} placeholder="Customer name" /></div>
                  <div><label className="label">Rating</label><input className="input" type="number" min={1} max={5} value={item.rating||5} onChange={e=>setItems(items.map(x=>x._id===item._id?{...x,rating:Number(e.target.value)}:x))} /></div>
                  <div className="span-2"><label className="label">Title / role (optional)</label><input className="input" value={item.title||''} onChange={e=>setItems(items.map(x=>x._id===item._id?{...x,title:e.target.value}:x))} placeholder="Title / role (optional)" /></div>
                  <div className="span-2">
                    <label className="label">Avatar (upload or URL)</label>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      <input className="input" style={{ flex: 1, minWidth: 200 }} value={item.avatarUrl||''} onChange={e=>setItems(items.map(x=>x._id===item._id?{...x,avatarUrl:e.target.value}:x))} placeholder="Avatar URL" />
                      <label className="admin-upload">
                        {rowUploading === item._id+'avatarUrl' ? 'Uploading…' : 'Upload'}
                        <input type="file" accept="image/*" disabled={!!rowUploading}
                          onChange={e=>uploadRowImage(item._id, e.target.files?.[0] || null, 'avatarUrl')} />
                      </label>
                    </div>
                  </div>
                  <div className="span-2"><label className="label">Message</label><textarea className="textarea" value={item.message||''} onChange={e=>setItems(items.map(x=>x._id===item._id?{...x,message:e.target.value}:x))} /></div>
                </div>}
                {type === 'featured' && <div><p style={{ fontWeight: 700 }}>{item.product?.name || 'Product'}</p><p className="muted" style={{ fontSize: '.84rem' }}>{item.product?.category?.name}</p></div>}
                <div className="cms-row-foot">
                  <label className="admin-check"><input type="checkbox" checked={!!item.isActive} onChange={e=>setItems(items.map(x=>x._id===item._id?{...x,isActive:e.target.checked}:x))} /> Active</label>
                  <label className="muted" style={{ fontSize: '.84rem', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 8 }}>Sort
                    <input className="input" style={{ width: 78, minHeight: 36, padding: '6px 10px' }} type="number" value={item.sortOrder||0} onChange={e=>setItems(items.map(x=>x._id===item._id?{...x,sortOrder:Number(e.target.value)}:x))} />
                  </label>
                  <div className="inline-actions" style={{ marginLeft: 'auto' }}>
                    <button onClick={()=>save(item)}>Save</button>
                    <button className="danger" onClick={()=>del(item._id)}>Delete</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </AdminShell>
  );
}
