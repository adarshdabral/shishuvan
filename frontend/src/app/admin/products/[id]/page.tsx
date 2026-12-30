'use client';
import { Fragment, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { AdminShell } from '@/components/AdminShell';
import { api, uploadFile } from '@/lib/api';
import { ProductImageEditor } from '@/components/admin/ProductImageEditor';
import { VariantAttributesEditor } from '@/components/admin/VariantAttributesEditor';
import { SpecificationsEditor } from '@/components/admin/SpecificationsEditor';
import { AgeGroupsEditor } from '@/components/admin/AgeGroupsEditor';
import { EmptyState, Icon, LoadingState, StatusBadge } from '@/components/ui';

export default function AdminProductDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [categories, setCategories] = useState<any[]>([]);
  const [ageOptions, setAgeOptions] = useState<readonly string[]>([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [variantUploading, setVariantUploading] = useState(false);
  const [variantForm, setVariantForm] = useState<any>({ sku:'', ageGroupLabel:'', minAgeMonths:0, maxAgeMonths:0, price:0, discountedPrice:'', stock:0, lowStockThreshold:5, imageUrl:'', attributes:[] });

  const load = async () => {
    const [p, c, a] = await Promise.all([api(`/admin/products/${params.id}`), api('/admin/categories'), api('/admin/age-groups')]);
    setData(p); setCategories(c.categories || []);
    setAgeOptions(a.selectableAgeGroups || [...(a.ageGroups?.map((x: any) => x.label) || []), a.allAgesLabel].filter(Boolean));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load().catch((e:any)=>setErr(e.message)); }, [params.id]);

  const saveProduct = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setMsg('');
    try {
      const p = data.product;
      await api(`/admin/products/${p._id}`, { method: 'PUT', json: {
        name: p.name, description: p.description, shortDescription: p.shortDescription, category: p.category?._id || p.category,
        gender: p.gender, images: (p.images || []).map((image: any, index: number) => ({ ...image, isPrimary: index === 0, sortOrder: index })),
        isActive: p.isActive, isFeatured: p.isFeatured,
        specifications: p.specifications || [], ageGroups: p.ageGroups || [], tags: p.tags || []
      }});
      setMsg('Product saved.');
      load();
    } catch (e:any) { setErr(e.message); }
  };

  const productAction = async (action: 'toggle' | 'archive' | 'restore' | 'delete') => {
    setErr(''); setMsg(''); setBusy(true);
    try {
      const p = data.product;
      if (action === 'toggle') {
        const res = await api(`/admin/products/${p._id}`, { method: 'PUT', json: { isActive: !p.isActive } });
        setMsg(res.product.isActive ? 'Product activated.' : 'Product deactivated and hidden from storefront.');
      } else if (action === 'archive') {
        await api(`/admin/products/${p._id}/archive`, { method: 'POST' });
        setMsg('Product archived.');
      } else if (action === 'restore') {
        await api(`/admin/products/${p._id}/restore`, { method: 'POST' });
        setMsg('Product restored and active.');
      } else {
        const ok = confirm(`Permanently delete "${p.name}"?\n\nThis removes its variants, reviews and cart entries. Historical orders, payments and stock movements remain intact via their snapshots. Archive instead if you only want to hide it.`);
        if (!ok) return;
        await api(`/admin/products/${p._id}`, { method: 'DELETE' });
        router.push('/admin/products');
        return;
      }
      await load();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  };

  const addVariant = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setMsg('');
    try {
      const payload: any = { ...variantForm, price: Number(variantForm.price), minAgeMonths: Number(variantForm.minAgeMonths), maxAgeMonths: Number(variantForm.maxAgeMonths), stock: Number(variantForm.stock), lowStockThreshold: Number(variantForm.lowStockThreshold), discountedPrice: variantForm.discountedPrice === '' ? null : Number(variantForm.discountedPrice) };
      if (payload.imageUrl) payload.images = [{ url: payload.imageUrl, alt: payload.ageGroupLabel }];
      delete payload.imageUrl;
      await api(`/admin/products/${params.id}/variants`, { method: 'POST', json: payload });
      setMsg('Variant added.');
      setVariantForm({ sku:'', ageGroupLabel:'', minAgeMonths:0, maxAgeMonths:0, price:0, discountedPrice:'', stock:0, lowStockThreshold:5, imageUrl:'', attributes:[] });
      load();
    } catch (e:any) { setErr(e.message); }
  };

  const uploadVariantImage = async (file: File | null) => {
    if (!file) return;
    setVariantUploading(true); setErr('');
    try {
      const res = await uploadFile('/admin/uploads/image', file);
      setVariantForm((f:any) => ({ ...f, imageUrl: res.url }));
      setMsg('Variant image uploaded.');
    } catch (e:any) { setErr(e.message || 'Upload failed'); }
    finally { setVariantUploading(false); }
  };

  const updateVariant = async (v: any) => {
    setErr(''); setMsg('');
    try {
      if ((v.attributes || []).some((attribute: any) => !attribute.key.trim() || !attribute.value.trim())) {
        throw new Error('Each variant attribute needs both a name and a value.');
      }
      await api(`/admin/variants/${v._id}`, { method: 'PUT', json: {
        sku: v.sku, ageGroupLabel: v.ageGroupLabel, minAgeMonths: Number(v.minAgeMonths), maxAgeMonths: Number(v.maxAgeMonths),
        price: Number(v.price), discountedPrice: v.discountedPrice === '' || v.discountedPrice === null ? null : Number(v.discountedPrice),
        stock: Number(v.stock), lowStockThreshold: Number(v.lowStockThreshold), isActive: v.isActive, attributes: v.attributes || []
      }});
      setMsg(`Variant ${v.sku} updated.`);
      load();
    } catch (e:any) { setErr(e.message); }
  };

  const deleteVariant = async (id: string) => {
    if (!confirm('Delete this variant?')) return;
    await api(`/admin/variants/${id}`, { method: 'DELETE' });
    load();
  };

  if (!data) return <AdminShell title="Product"><LoadingState label="Loading product…" /></AdminShell>;
  const p = data.product;
  const variants = data.variants || [];

  return (
    <AdminShell title={`Product: ${p.name}`}>
      {msg && <p className="notice notice--success">{msg}</p>}
      {err && <p className="notice notice--error">{err}</p>}

      <div className="panel" style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <strong>Status:</strong>
          {p.isArchived ? <StatusBadge value="archived" /> : <StatusBadge value={p.isActive ? 'active' : 'inactive'} />}
        </div>
        <div className="inline-actions" style={{ marginLeft: 'auto' }}>
          {!p.isArchived && <button type="button" disabled={busy} onClick={() => productAction('toggle')}>{p.isActive ? 'Deactivate' : 'Activate'}</button>}
          {p.isArchived
            ? <button type="button" disabled={busy} onClick={() => productAction('restore')}>Restore</button>
            : <button type="button" disabled={busy} onClick={() => productAction('archive')}>Archive</button>}
          <button type="button" className="danger" disabled={busy} onClick={() => productAction('delete')}>Delete permanently</button>
        </div>
      </div>

      <form onSubmit={saveProduct} className="panel">
        <div className="panel-head"><div><p className="eyebrow">Product details</p><h2 style={{ marginTop: 6 }}>Core information</h2></div><Icon name="edit" size={20} /></div>
        <div className="form-grid cols-2">
          <div><label className="label" htmlFor="pd-name">Name</label><input id="pd-name" className="input" value={p.name} onChange={e=>setData({...data, product:{...p, name:e.target.value}})} /></div>
          <div><label className="label" htmlFor="pd-cat">Category</label><select id="pd-cat" className="select" value={p.category?._id || p.category} onChange={e=>setData({...data, product:{...p, category:e.target.value}})}>{categories.map((c:any)=><option key={c._id} value={c._id}>{c.name}</option>)}</select></div>
          <div><label className="label" htmlFor="pd-gender">Gender</label><select id="pd-gender" className="select" value={p.gender} onChange={e=>setData({...data, product:{...p, gender:e.target.value}})}><option value="unisex">Unisex</option><option value="boys">Boys</option><option value="girls">Girls</option></select></div>
          <div className="span-2">
            <ProductImageEditor
              images={p.images || []}
              altText={p.name || 'Product image'}
              onChange={images => setData((current: any) => ({ ...current, product: { ...current.product, images } }))}
              onBusyChange={setUploading}
            />
          </div>
          <div className="span-2"><label className="label" htmlFor="pd-short">Short description</label><input id="pd-short" className="input" value={p.shortDescription||''} onChange={e=>setData({...data, product:{...p, shortDescription:e.target.value}})} /></div>
          <div className="span-2"><label className="label" htmlFor="pd-desc">Description</label><textarea id="pd-desc" className="textarea" value={p.description||''} onChange={e=>setData({...data, product:{...p, description:e.target.value}})} /></div>
          <div className="span-2">
            <AgeGroupsEditor value={p.ageGroups || []} options={ageOptions}
              onChange={ageGroups => setData((current: any) => ({ ...current, product: { ...current.product, ageGroups } }))} />
          </div>
          <div className="span-2">
            <SpecificationsEditor specifications={p.specifications || []}
              onChange={specifications => setData((current: any) => ({ ...current, product: { ...current.product, specifications } }))} />
          </div>
          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'center' }}>
            <label className="admin-check"><input type="checkbox" checked={!!p.isActive} onChange={e=>setData({...data, product:{...p, isActive:e.target.checked}})} /> Active</label>
            <label className="admin-check"><input type="checkbox" checked={!!p.isFeatured} onChange={e=>setData({...data, product:{...p, isFeatured:e.target.checked}})} /> Featured</label>
          </div>
          <div className="span-2"><button className="btn btn-primary" type="submit" disabled={uploading}>Save product <Icon name="check" size={16} /></button></div>
        </div>
      </form>

      <section className="panel">
        <div className="panel-head">
          <div><p className="eyebrow">Purchasable SKUs</p><h2 style={{ marginTop: 6 }}>Age-specific variants</h2><p>Each variant has its own age range, price, SKU, and stock. Cart/orders use the selected variant.</p></div>
          <span className="badge badge-brand">{variants.length} variants</span>
        </div>
        {variants.length === 0 ? (
          <EmptyState icon="layers" title="No variants yet" description="Add at least one age-specific variant so the product can be purchased." />
        ) : (
          <div className="table-scroll">
            <table className="admin-table">
              <thead><tr><th>SKU</th><th>Age label</th><th>Min mo</th><th>Max mo</th><th>Price</th><th>Discounted</th><th>Stock</th><th>Low</th><th>Active</th><th>Actions</th></tr></thead>
              <tbody>
                {variants.map((v:any, idx:number) => (
                  <Fragment key={v._id}>
                    <tr>
                      <td><input className="input" aria-label={`${v.sku} SKU`} style={{ minHeight: 36, padding: '6px 9px', width: 110 }} value={v.sku} onChange={e=>{ const nv=[...variants]; nv[idx]={...v, sku:e.target.value}; setData({...data, variants:nv}); }} /></td>
                      <td><input className="input" aria-label={`${v.sku} option label`} style={{ minHeight: 36, padding: '6px 9px', width: 120 }} value={v.ageGroupLabel} onChange={e=>{ const nv=[...variants]; nv[idx]={...v, ageGroupLabel:e.target.value}; setData({...data, variants:nv}); }} /></td>
                      <td><input className="input" aria-label={`${v.sku} minimum age`} style={{ minHeight: 36, padding: '6px 9px', width: 70 }} type="number" min="0" value={v.minAgeMonths} onChange={e=>{ const nv=[...variants]; nv[idx]={...v, minAgeMonths:e.target.value}; setData({...data, variants:nv}); }} /></td>
                      <td><input className="input" aria-label={`${v.sku} maximum age`} style={{ minHeight: 36, padding: '6px 9px', width: 70 }} type="number" min="0" value={v.maxAgeMonths} onChange={e=>{ const nv=[...variants]; nv[idx]={...v, maxAgeMonths:e.target.value}; setData({...data, variants:nv}); }} /></td>
                      <td><input className="input" aria-label={`${v.sku} price`} style={{ minHeight: 36, padding: '6px 9px', width: 90 }} type="number" min="0" step="0.01" value={v.price} onChange={e=>{ const nv=[...variants]; nv[idx]={...v, price:e.target.value}; setData({...data, variants:nv}); }} /></td>
                      <td><input className="input" aria-label={`${v.sku} discounted price`} style={{ minHeight: 36, padding: '6px 9px', width: 90 }} type="number" min="0" step="0.01" value={v.discountedPrice ?? ''} onChange={e=>{ const nv=[...variants]; nv[idx]={...v, discountedPrice:e.target.value}; setData({...data, variants:nv}); }} /></td>
                      <td><input className="input" aria-label={`${v.sku} stock`} style={{ minHeight: 36, padding: '6px 9px', width: 76 }} type="number" min="0" step="1" value={v.stock} onChange={e=>{ const nv=[...variants]; nv[idx]={...v, stock:e.target.value}; setData({...data, variants:nv}); }} /></td>
                      <td><input className="input" aria-label={`${v.sku} low stock threshold`} style={{ minHeight: 36, padding: '6px 9px', width: 64 }} type="number" min="0" step="1" value={v.lowStockThreshold} onChange={e=>{ const nv=[...variants]; nv[idx]={...v, lowStockThreshold:e.target.value}; setData({...data, variants:nv}); }} /></td>
                      <td><input aria-label={`${v.sku} active`} type="checkbox" style={{ width: 18, height: 18, accentColor: 'var(--primary)' }} checked={!!v.isActive} onChange={e=>{ const nv=[...variants]; nv[idx]={...v, isActive:e.target.checked}; setData({...data, variants:nv}); }} /></td>
                      <td><div className="inline-actions" style={{ whiteSpace: 'nowrap' }}><button type="button" onClick={()=>updateVariant(v)}>Save</button><button type="button" className="danger" onClick={()=>deleteVariant(v._id)}>Delete</button></div></td>
                    </tr>
                    <tr><td colSpan={10}><VariantAttributesEditor attributes={v.attributes || []} onChange={attributes => { const nv=[...variants]; nv[idx]={...v, attributes}; setData({...data, variants:nv}); }} /></td></tr>
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <form onSubmit={addVariant} className="panel">
        <div className="panel-head"><div><p className="eyebrow">New SKU</p><h2 style={{ marginTop: 6 }}>Add variant</h2></div><Icon name="plus" size={20} /></div>
        <div className="form-grid cols-4">
          <div><label className="label" htmlFor="av-sku">SKU</label><input id="av-sku" className="input" value={variantForm.sku} onChange={e=>setVariantForm({...variantForm, sku:e.target.value})} required placeholder="ABC-02" /></div>
          <div><label className="label" htmlFor="av-age">Age label</label><input id="av-age" className="input" value={variantForm.ageGroupLabel} onChange={e=>setVariantForm({...variantForm, ageGroupLabel:e.target.value})} required placeholder="2-6 months" /></div>
          <div><label className="label" htmlFor="av-min">Min age (months)</label><input id="av-min" className="input" type="number" value={variantForm.minAgeMonths} onChange={e=>setVariantForm({...variantForm, minAgeMonths:e.target.value})} required /></div>
          <div><label className="label" htmlFor="av-max">Max age (months)</label><input id="av-max" className="input" type="number" value={variantForm.maxAgeMonths} onChange={e=>setVariantForm({...variantForm, maxAgeMonths:e.target.value})} required /></div>
          <div><label className="label" htmlFor="av-price">Price (₹)</label><input id="av-price" className="input" type="number" value={variantForm.price} onChange={e=>setVariantForm({...variantForm, price:e.target.value})} required /></div>
          <div><label className="label" htmlFor="av-disc">Discounted price (optional)</label><input id="av-disc" className="input" type="number" value={variantForm.discountedPrice} onChange={e=>setVariantForm({...variantForm, discountedPrice:e.target.value})} /></div>
          <div><label className="label" htmlFor="av-stock">Stock</label><input id="av-stock" className="input" type="number" value={variantForm.stock} onChange={e=>setVariantForm({...variantForm, stock:e.target.value})} required /></div>
          <div><label className="label" htmlFor="av-low">Low stock threshold</label><input id="av-low" className="input" type="number" value={variantForm.lowStockThreshold} onChange={e=>setVariantForm({...variantForm, lowStockThreshold:e.target.value})} /></div>
          <div className="span-2"><VariantAttributesEditor attributes={variantForm.attributes} onChange={attributes=>setVariantForm({...variantForm, attributes})} /></div>
          <div className="span-2">
            <label className="label" htmlFor="av-img">Variant image (optional, upload or URL)</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <input id="av-img" className="input" style={{ flex: 1, minWidth: 180 }} value={variantForm.imageUrl} onChange={e=>setVariantForm({...variantForm, imageUrl:e.target.value})} placeholder="https://..." />
              <label className="admin-upload">
                {variantUploading ? 'Uploading…' : 'Upload'}
                <input type="file" accept="image/*" disabled={variantUploading} onChange={e=>uploadVariantImage(e.target.files?.[0] || null)} />
              </label>
            </div>
          </div>
          <div className="span-2" style={{ display: 'flex', alignItems: 'end' }}><button className="btn btn-primary" type="submit">Add variant</button></div>
        </div>
      </form>
    </AdminShell>
  );
}
