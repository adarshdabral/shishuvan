'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AdminShell } from '@/components/AdminShell';
import { api, API_URL } from '@/lib/api';
import { ProductImageEditor } from '@/components/admin/ProductImageEditor';
import { VariantAttributesEditor } from '@/components/admin/VariantAttributesEditor';
import { EmptyState, Icon, StatusBadge } from '@/components/ui';

const newVariant = () => ({
  sku: '',
  ageGroupLabel: '',
  minAgeMonths: '',
  maxAgeMonths: '',
  price: '',
  stock: '0',
  lowStockThreshold: '5',
  attributes: [] as { key: string; value: string }[],
});

export default function AdminProductsPage() {
  const [products, setProducts] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [form, setForm] = useState<any>({ name: '', description: '', shortDescription: '', category: '', gender: 'unisex', images: [], isActive: true, isFeatured: false, variants: [newVariant()] });
  const [categories, setCategories] = useState<any[]>([]);
  const [uploading, setUploading] = useState(false);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvBusy, setCsvBusy] = useState(false);
  const [csvResult, setCsvResult] = useState<any>(null);

  const load = async () => {
    const [p, c] = await Promise.all([api(`/admin/products?q=${encodeURIComponent(q)}`), api('/admin/categories')]);
    setProducts(p.products || []); setCategories(c.categories || []);
  };
  useEffect(() => { load().catch((e:any)=>setErr(e.message)); /* eslint-disable-next-line */ }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setMsg('');
    try {
      const variants = form.variants.map((variant: any) => ({
        ...variant,
        minAgeMonths: Number(variant.minAgeMonths),
        maxAgeMonths: Number(variant.maxAgeMonths),
        price: Number(variant.price),
        stock: Number(variant.stock),
        lowStockThreshold: Number(variant.lowStockThreshold),
      }));
      await api('/admin/products', { method: 'POST', json: { ...form, variants, tags: [] } });
      setMsg('Product and variants created.');
      setForm({ name: '', description: '', shortDescription: '', category: '', gender: 'unisex', images: [], isActive: true, isFeatured: false, variants: [newVariant()] });
      load();
    } catch (e: any) { setErr(e.message); }
  };

  const updateVariantDraft = (index: number, patch: Record<string, unknown>) => {
    setForm((current: any) => ({
      ...current,
      variants: current.variants.map((variant: any, currentIndex: number) => currentIndex === index ? { ...variant, ...patch } : variant),
    }));
  };

  const runCsv = async (dryRun: boolean) => {
    if (!csvFile) { setErr('Please choose a CSV file first.'); return; }
    setErr(''); setMsg(''); setCsvBusy(true); setCsvResult(null);
    try {
      const fd = new FormData();
      fd.append('file', csvFile);
      const res = await fetch(`${API_URL}/admin/csv/import?dryRun=${dryRun ? 'true' : 'false'}`, { method: 'POST', credentials: 'include', body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'CSV import failed');
      setCsvResult(data);
      setMsg(dryRun ? 'CSV preview ready. Review errors/rows, then click "Import now".' : 'CSV import completed.');
      if (!dryRun) load();
    } catch (e: any) { setErr(e.message || 'CSV import failed'); }
    finally { setCsvBusy(false); }
  };

  return (
    <AdminShell title="Products">
      {msg && <p className="notice notice--success">{msg}</p>}
      {err && <p className="notice notice--error">{err}</p>}

      <section className="panel">
        <div className="panel-head"><div><p className="eyebrow">Catalogue</p><h2 style={{ marginTop: 6 }}>Add product</h2></div><Icon name="box" size={20} /></div>
        <form onSubmit={create} className="form-grid cols-2">
          <div><label className="label" htmlFor="ap-name">Name</label><input id="ap-name" className="input" value={form.name} onChange={e=>setForm({...form,name:e.target.value})} required /></div>
          <div><label className="label" htmlFor="ap-cat">Category</label><select id="ap-cat" className="select" value={form.category} onChange={e=>setForm({...form,category:e.target.value})} required><option value="">Select category</option>{categories.map((c:any)=><option key={c._id} value={c._id}>{c.name}</option>)}</select></div>
          <div><label className="label" htmlFor="ap-gender">Gender</label><select id="ap-gender" className="select" value={form.gender} onChange={e=>setForm({...form,gender:e.target.value})}><option value="unisex">Unisex</option><option value="boys">Boys</option><option value="girls">Girls</option></select></div>
          <div className="span-2">
            <ProductImageEditor
              images={form.images}
              altText={form.name || 'Product image'}
              onChange={images => setForm((current: any) => ({ ...current, images }))}
              onBusyChange={setUploading}
            />
          </div>
          <div className="span-2"><label className="label" htmlFor="ap-short">Short description</label><input id="ap-short" className="input" value={form.shortDescription} onChange={e=>setForm({...form,shortDescription:e.target.value})} /></div>
          <div className="span-2"><label className="label" htmlFor="ap-desc">Description</label><textarea id="ap-desc" className="textarea" value={form.description} onChange={e=>setForm({...form,description:e.target.value})} /></div>
          <div className="span-2">
            <div className="panel-head"><div><p className="eyebrow">Purchasable options</p><h3 style={{ marginTop: 6 }}>Product variants</h3></div>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setForm((current: any) => ({ ...current, variants: [...current.variants, newVariant()] }))}>Add variant</button>
            </div>
            {form.variants.map((variant: any, index: number) => (
              <fieldset key={index} className="panel" style={{ marginBottom: 14 }}>
                <legend className="label">Variant {index + 1}</legend>
                <div className="form-grid cols-4">
                  <div><label className="label" htmlFor={`ap-v${index}-sku`}>SKU</label><input id={`ap-v${index}-sku`} className="input" value={variant.sku} onChange={event => updateVariantDraft(index, { sku: event.target.value })} required /></div>
                  <div><label className="label" htmlFor={`ap-v${index}-age`}>Option label</label><input id={`ap-v${index}-age`} className="input" value={variant.ageGroupLabel} onChange={event => updateVariantDraft(index, { ageGroupLabel: event.target.value })} placeholder="2-3 years / Lavender, size 3Y" required /></div>
                  <div><label className="label" htmlFor={`ap-v${index}-min`}>Min age (months)</label><input id={`ap-v${index}-min`} className="input" type="number" min="0" value={variant.minAgeMonths} onChange={event => updateVariantDraft(index, { minAgeMonths: event.target.value })} required /></div>
                  <div><label className="label" htmlFor={`ap-v${index}-max`}>Max age (months)</label><input id={`ap-v${index}-max`} className="input" type="number" min="0" value={variant.maxAgeMonths} onChange={event => updateVariantDraft(index, { maxAgeMonths: event.target.value })} required /></div>
                  <div><label className="label" htmlFor={`ap-v${index}-price`}>Price (₹)</label><input id={`ap-v${index}-price`} className="input" type="number" min="0" step="0.01" value={variant.price} onChange={event => updateVariantDraft(index, { price: event.target.value })} required /></div>
                  <div><label className="label" htmlFor={`ap-v${index}-stock`}>Stock</label><input id={`ap-v${index}-stock`} className="input" type="number" min="0" step="1" value={variant.stock} onChange={event => updateVariantDraft(index, { stock: event.target.value })} required /></div>
                  <div><label className="label" htmlFor={`ap-v${index}-low`}>Low-stock threshold</label><input id={`ap-v${index}-low`} className="input" type="number" min="0" step="1" value={variant.lowStockThreshold} onChange={event => updateVariantDraft(index, { lowStockThreshold: event.target.value })} required /></div>
                  <div className="span-2"><VariantAttributesEditor attributes={variant.attributes} onChange={attributes => updateVariantDraft(index, { attributes })} /></div>
                  {form.variants.length > 1 && <div className="span-2"><button type="button" className="btn btn-outline btn-sm" onClick={() => setForm((current: any) => ({ ...current, variants: current.variants.filter((_: any, currentIndex: number) => currentIndex !== index) }))}>Remove variant</button></div>}
                </div>
              </fieldset>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 24, alignItems: 'center', flexWrap: 'wrap' }}>
            <label className="admin-check"><input type="checkbox" checked={form.isActive} onChange={e=>setForm({...form,isActive:e.target.checked})} /> Active</label>
            <label className="admin-check"><input type="checkbox" checked={form.isFeatured} onChange={e=>setForm({...form,isFeatured:e.target.checked})} /> Featured</label>
          </div>
          <div className="span-2"><button className="btn btn-primary" type="submit" disabled={uploading}>Create product <Icon name="plus" size={16} /></button></div>
        </form>
      </section>

      <section className="panel">
        <div className="panel-head"><div><p className="eyebrow">Bulk import</p><h2 style={{ marginTop: 6 }}>Import products (CSV)</h2><p>Upload a CSV to create/update products and age variants by SKU. Use dry-run first to preview validation.</p></div><Icon name="layers" size={20} /></div>
        <div className="admin-toolbar">
          <a className="btn btn-outline" href={`${API_URL}/admin/csv/template`} target="_blank" rel="noreferrer">Download CSV template</a>
          <input type="file" accept=".csv,text/csv" onChange={e=>setCsvFile(e.target.files?.[0] || null)} className="input" style={{ width: 'auto' }} />
          <button className="btn btn-outline" onClick={()=>runCsv(true)} disabled={csvBusy || !csvFile}>{csvBusy ? 'Working…' : 'Preview (dry run)'}</button>
          <button className="btn btn-primary" onClick={()=>runCsv(false)} disabled={csvBusy || !csvFile}>{csvBusy ? 'Working…' : 'Import now'}</button>
        </div>
        {csvResult && (
          <div style={{ marginTop: 18, fontSize: '.9rem' }}>
            <div className="admin-notif">
              <p style={{ fontWeight: 700 }}>{csvResult.dryRun ? 'Preview result' : 'Import result'}</p>
              <p className="muted" style={{ marginTop: 4 }}>Rows: {csvResult.summary?.totalRows} · Ready: {csvResult.summary?.readyRows} · Imported: {csvResult.summary?.importedRows} · Skipped: {csvResult.summary?.skippedRows} · Failed: {csvResult.summary?.failedRows}</p>
            </div>
            {csvResult.errors?.length > 0 && (
              <div className="notice notice--error" style={{ marginTop: 10, flexDirection: 'column', gap: 6 }}>
                <strong>Row errors</strong>
                <ul style={{ paddingLeft: 18, margin: 0 }}>
                  {csvResult.errors.slice(0,20).map((er:any, i:number)=><li key={i}>Row {er.row}{er.sku ? ` (${er.sku})` : ''}: {er.message}</li>)}
                </ul>
              </div>
            )}
            {csvResult.skipped?.length > 0 && (
              <div className="admin-notif" style={{ marginTop: 10 }}>
                <strong>Skipped rows</strong>
                <ul style={{ paddingLeft: 18, margin: '6px 0 0' }}>
                  {csvResult.skipped.slice(0,20).map((row:any, i:number)=><li key={i}>Row {row.row}{row.sku ? ` (${row.sku})` : ''}: {row.message}</li>)}
                </ul>
              </div>
            )}
            {csvResult.preview?.length > 0 && (
              <div className="table-scroll" style={{ marginTop: 12 }}>
                <table className="admin-table" style={{ fontSize: '.8rem' }}>
                  <thead><tr><th>Row</th><th>Action</th><th>Product</th><th>SKU</th><th>Age</th><th>Price</th><th>Stock</th></tr></thead>
                  <tbody>{csvResult.preview.map((r:any,i:number)=>(<tr key={i}><td>{r.row}</td><td>{r.action}</td><td>{r.productName}</td><td>{r.variantSku}</td><td>{r.ageGroupLabel}</td><td>{r.price}</td><td>{r.stock}</td></tr>))}</tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-head"><div><p className="eyebrow">All products</p><h2 style={{ marginTop: 6 }}>{products.length} {products.length === 1 ? 'product' : 'products'}</h2></div></div>
        <div className="admin-toolbar" style={{ marginBottom: 18 }}>
          <input className="input" placeholder="Search products…" value={q} onChange={e=>setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') load(); }} />
          <button className="btn btn-primary" onClick={load}>Search</button>
        </div>
        {products.length === 0 ? (
          <EmptyState icon="box" title="No products found" description="Create a product above or try another search." />
        ) : (
          <div className="table-scroll">
            <table className="admin-table">
              <thead><tr><th>Product</th><th>Category</th><th>Gender</th><th>Variants</th><th>Stock</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {products.map((p:any) => (
                  <tr key={p._id}>
                    <td style={{ fontWeight: 700 }}>{p.name}</td>
                    <td className="muted">{p.category?.name}</td>
                    <td className="muted" style={{ textTransform: 'capitalize' }}>{p.gender}</td>
                    <td>{p.variantSummary?.count || 0}</td>
                    <td>{p.variantSummary?.totalStock || 0}</td>
                    <td><StatusBadge value={p.isActive ? 'active' : 'inactive'} /></td>
                    <td><Link href={`/admin/products/${p._id}`} className="textlink" style={{ whiteSpace: 'nowrap', fontSize: '.85rem' }}>Manage →</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </AdminShell>
  );
}
