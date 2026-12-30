'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AdminShell } from '@/components/AdminShell';
import { api, API_URL, uploadFilesWithProgress } from '@/lib/api';
import { ProductImageEditor } from '@/components/admin/ProductImageEditor';
import { VariantAttributesEditor } from '@/components/admin/VariantAttributesEditor';
import { SpecificationsEditor } from '@/components/admin/SpecificationsEditor';
import { AgeGroupsEditor } from '@/components/admin/AgeGroupsEditor';
import { EmptyState, Icon, StatusBadge } from '@/components/ui';

const emptyForm = () => ({
  name: '', description: '', shortDescription: '', category: '', gender: 'unisex',
  images: [] as any[], specifications: [] as { key: string; value: string }[],
  ageGroups: [] as string[], isActive: true, isFeatured: false,
  variants: [newVariant()],
});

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
  const [status, setStatus] = useState<'all' | 'active' | 'inactive' | 'archived'>('all');
  const [ageFilter, setAgeFilter] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [shopTotal, setShopTotal] = useState<number | null>(null);
  const [shopCountError, setShopCountError] = useState('');
  const [loading, setLoading] = useState(false);
  const [quickUploadId, setQuickUploadId] = useState('');
  const [quickUploadProgress, setQuickUploadProgress] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkAgeGroups, setBulkAgeGroups] = useState<string[]>([]);
  const [showBulkAge, setShowBulkAge] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [form, setForm] = useState<any>(emptyForm());
  const [categories, setCategories] = useState<any[]>([]);
  const [ageOptions, setAgeOptions] = useState<readonly string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvBusy, setCsvBusy] = useState(false);
  const [csvResult, setCsvResult] = useState<any>(null);
  const [busyId, setBusyId] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ q, status, page: String(page), limit: String(limit) });
      if (ageFilter) params.set('ageGroup', ageFilter);
      const [productsResult, categoriesResult, shopResult] = await Promise.allSettled([
        api(`/admin/products?${params}`),
        api('/admin/categories'),
        api('/catalog/products?limit=1'),
      ]);
      if (productsResult.status === 'rejected') throw productsResult.reason;
      if (categoriesResult.status === 'rejected') throw categoriesResult.reason;
      const p = productsResult.value;
      const c = categoriesResult.value;
      setProducts(p.products || []); setCategories(c.categories || []);
      setPages(p.pages || 1); setTotal(p.total || 0);
      setSelectedIds([]);
      if (shopResult.status === 'fulfilled' && Number.isInteger(shopResult.value.total) && shopResult.value.total >= 0) {
        setShopTotal(shopResult.value.total);
        setShopCountError('');
      } else {
        setShopTotal(null);
        setShopCountError(shopResult.status === 'rejected'
          ? `Could not sync the storefront count: ${shopResult.reason instanceof Error ? shopResult.reason.message : String(shopResult.reason)}`
          : 'The storefront returned an invalid product count.');
      }
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    load().catch((e:any)=>setErr(e.message));
    api('/admin/age-groups').then(r => setAgeOptions(
      r.selectableAgeGroups || [...(r.ageGroups?.map((a: any) => a.label) || []), r.allAgesLabel].filter(Boolean)
    )).catch(() => {});
    /* eslint-disable-next-line */
  }, [status, ageFilter, page, limit]);

  const bulkAction = async (action: 'set_age_groups' | 'activate' | 'deactivate' | 'archive' | 'restore' | 'delete', ageGroups?: string[]) => {
    if (!selectedIds.length) { setErr('Select at least one product first.'); return; }
    if (action === 'delete' && !confirm(
      `Permanently delete ${selectedIds.length} selected product(s)? This cannot be undone. Products in active orders are protected, and no products will be deleted if any selected product is protected.`
    )) return;
    setErr(''); setMsg('');
    try {
      const res = await api('/admin/products/bulk', { method: 'POST', json: { ids: selectedIds, action, ...(ageGroups ? { ageGroups } : {}) } });
      if (action === 'delete') {
        if (res.failures?.length) {
          const failure = res.failures[0];
          setErr(`Deleted ${res.deleted} product(s), then could not delete ${failure.name}: ${failure.message}${res.notAttempted ? ` ${res.notAttempted} product(s) were not attempted.` : ''}`);
        } else {
          setMsg(`Permanently deleted ${res.deleted} product(s).`);
        }
        if (res.deleted === products.length && page > 1 && res.notAttempted === 0) {
          setSelectedIds([]);
          setPage(current => Math.max(1, current - 1));
        } else {
          load().catch((error: any) => setErr(error.message || 'Could not refresh the product list.'));
        }
      } else {
        setMsg(`Updated ${res.updated} product(s).`);
        load().catch((error: any) => setErr(error.message || 'Could not refresh the product list.'));
      }
      setShowBulkAge(false);
    } catch (e: any) { setErr(e.message); }
  };
  const deriveAgeGroups = async () => {
    setErr(''); setMsg('');
    try {
      const res = await api('/admin/products/derive-age-groups', { method: 'POST' });
      setMsg(`Derived age groups for ${res.updated} product(s) from their variant age ranges.`);
      load();
    } catch (e: any) { setErr(e.message); }
  };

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
      setForm(emptyForm());
      load();
    } catch (e: any) { setErr(e.message); }
  };

  const updateVariantDraft = (index: number, patch: Record<string, unknown>) => {
    setForm((current: any) => ({
      ...current,
      variants: current.variants.map((variant: any, currentIndex: number) => currentIndex === index ? { ...variant, ...patch } : variant),
    }));
  };

  const productAction = async (p: any, action: 'toggle' | 'archive' | 'restore' | 'delete') => {
    setErr(''); setMsg(''); setBusyId(p._id);
    try {
      if (action === 'toggle') {
        const res = await api(`/admin/products/${p._id}`, { method: 'PUT', json: { isActive: !p.isActive } });
        setMsg(res.product.isActive ? `${p.name} is now active.` : `${p.name} is now inactive and hidden from the storefront.`);
      } else if (action === 'archive') {
        await api(`/admin/products/${p._id}/archive`, { method: 'POST' });
        setMsg(`${p.name} archived.`);
      } else if (action === 'restore') {
        await api(`/admin/products/${p._id}/restore`, { method: 'POST' });
        setMsg(`${p.name} restored and active.`);
      } else {
        const ok = confirm(`Permanently delete "${p.name}"?\n\nThis removes its variants, reviews and cart entries. Historical orders, payments and stock movements remain intact via their snapshots. Archive instead if you only want to hide it.`);
        if (!ok) return;
        await api(`/admin/products/${p._id}`, { method: 'DELETE' });
        setMsg(`${p.name} permanently deleted.`);
      }
      load();
    } catch (e: any) { setErr(e.message); }
    finally { setBusyId(''); }
  };

  const quickUpload = async (p: any, fileList: FileList | null) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const allowed = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);
    const invalid = files.find(f => !allowed.has(f.type) || f.size === 0 || f.size > 8 * 1024 * 1024);
    if (invalid) {
      setErr(`${invalid.name} is not a supported image or exceeds the 8 MB size limit.`);
      return;
    }
    setErr(''); setMsg(''); setQuickUploadId(p._id); setQuickUploadProgress(0);
    try {
      const detail = await api(`/admin/products/${p._id}`);
      const existing: any[] = detail.product?.images || [];
      if (existing.length + files.length > 10) {
        throw new Error(`A product can have up to 10 images (${existing.length} already saved).`);
      }
      const res = await uploadFilesWithProgress<{ files?: Array<{ url?: string; originalName?: string }> }>(
        '/admin/uploads/images', files, setQuickUploadProgress
      );
      if (!Array.isArray(res.files) || res.files.length !== files.length) {
        throw new Error('The server returned an invalid image upload response.');
      }
      const additions = res.files.map((file, index) => {
        const url = typeof file?.url === 'string' ? file.url : '';
        const validLocalPath = /^\/uploads\/[A-Za-z0-9_%.-]+$/.test(url) && !url.includes('..');
        if (!url || (!/^https?:\/\//i.test(url) && !validLocalPath)) {
          throw new Error('The server returned an invalid image URL. Expected a public HTTP(S) URL or a local /uploads path.');
        }
        return { url, alt: file.originalName || files[index].name, isPrimary: false, sortOrder: existing.length + index };
      });
      await api(`/admin/products/${p._id}`, { method: 'PUT', json: { images: [...existing, ...additions] } });
      setMsg(`Uploaded ${files.length} image(s) for ${p.name}. The new images are now live across the site.`);
      await load();
    } catch (e: any) {
      setErr(e.message || 'Quick image upload failed.');
    } finally {
      setQuickUploadId(''); setQuickUploadProgress(0);
    }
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
            <AgeGroupsEditor value={form.ageGroups} options={ageOptions}
              onChange={ageGroups => setForm((current: any) => ({ ...current, ageGroups }))} />
          </div>
          <div className="span-2">
            <SpecificationsEditor specifications={form.specifications}
              onChange={specifications => setForm((current: any) => ({ ...current, specifications }))} />
          </div>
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
          <input id="product-csv-file" aria-label="Product CSV file" type="file" accept=".csv,text/csv" onChange={e=>setCsvFile(e.target.files?.[0] || null)} className="input" style={{ width: 'auto' }} />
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
        <div className="panel-head"><div><p className="eyebrow">All products</p><h2 style={{ marginTop: 6 }}>{total} {total === 1 ? 'product' : 'products'}</h2>
          <p className="muted" role="status" style={{ margin: '5px 0 0', fontSize: '.82rem' }}>
            {shopTotal === null ? shopCountError || 'Loading storefront count…' : `${shopTotal} currently visible on /shop`}
          </p>
        </div>
          <label className="muted" style={{ fontSize: '.82rem', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            Rows per page
            <select className="select" aria-label="Rows per page" value={limit} onChange={e => { setLimit(Number(e.target.value)); setPage(1); }} style={{ width: 'auto', minHeight: 40 }}>
              {[20, 50, 100].map(size => <option key={size} value={size}>{size}</option>)}
            </select>
          </label>
        </div>
        <div className="admin-toolbar" style={{ marginBottom: 18 }}>
          <input className="input" placeholder="Search products…" aria-label="Search products" value={q} onChange={e=>setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { setPage(1); load(); } }} />
          <button className="btn btn-primary" onClick={() => { setPage(1); load(); }}>Search</button>
          <select className="select" aria-label="Filter by age group" value={ageFilter} onChange={e => { setAgeFilter(e.target.value); setPage(1); }}>
            <option value="">All age groups</option>
            <option value="__untagged__">Untagged products</option>
            {ageOptions.map(a => <option key={a} value={a}>{a}</option>)}
          </select>
          <div className="inline-actions">
            {(['all', 'active', 'inactive', 'archived'] as const).map(s => (
              <button key={s} type="button" className={status === s ? 'active' : ''} onClick={() => { setStatus(s); setPage(1); }}
                style={{ textTransform: 'capitalize', ...(status === s ? { background: 'var(--ink)', color: '#fff' } : {}) }}>{s}</button>
            ))}
          </div>
        </div>
        <div className="admin-toolbar" style={{ marginBottom: 14, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-outline btn-sm" onClick={deriveAgeGroups}>Derive age groups from variants</button>
          <span className="muted" style={{ fontSize: '.82rem' }}>{selectedIds.length} selected</span>
          <div className="inline-actions">
            <button type="button" disabled={!selectedIds.length} onClick={() => setShowBulkAge(v => !v)}>Set age groups</button>
            <button type="button" disabled={!selectedIds.length} onClick={() => bulkAction('activate')}>Activate</button>
            <button type="button" disabled={!selectedIds.length} onClick={() => bulkAction('deactivate')}>Deactivate</button>
            <button type="button" disabled={!selectedIds.length} onClick={() => bulkAction('archive')}>Archive</button>
            <button type="button" disabled={!selectedIds.length} onClick={() => bulkAction('restore')}>Restore</button>
            <button type="button" className="btn btn-outline btn-sm" disabled={!selectedIds.length}
              onClick={() => bulkAction('delete')} style={{ color: 'var(--rose)', borderColor: 'var(--rose)' }}>
              Delete selected
            </button>
          </div>
        </div>
        {showBulkAge && (
          <div className="panel" style={{ marginBottom: 16 }}>
            <AgeGroupsEditor value={bulkAgeGroups} options={ageOptions} onChange={setBulkAgeGroups} />
            <div className="inline-actions" style={{ marginTop: 10 }}>
              <button type="button" className="btn btn-primary btn-sm" disabled={!selectedIds.length} onClick={() => bulkAction('set_age_groups', bulkAgeGroups)}>Apply to {selectedIds.length} product(s)</button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowBulkAge(false)}>Cancel</button>
            </div>
          </div>
        )}
        {loading && products.length === 0 ? (
          <p className="muted" style={{ padding: '24px 0' }}>Loading products…</p>
        ) : products.length === 0 ? (
          <EmptyState icon="box" title="No products found" description="Create a product above or try another search." />
        ) : (
          <>
            <div className="table-scroll">
              <table className="admin-table">
                <thead><tr>
                  <th>#</th>
                  <th><input type="checkbox" aria-label="Select all products on this page"
                    checked={selectedIds.length === products.length && products.length > 0}
                    onChange={e => setSelectedIds(e.target.checked ? products.map((p: any) => p._id) : [])} /></th>
                  <th>Product</th><th>Category</th><th>Age groups</th><th>Variants</th><th>Stock</th><th>Status</th><th>Actions</th>
                </tr></thead>
                <tbody>
                  {products.map((p:any, index: number) => (
                    <tr key={p._id}>
                      <td className="muted" style={{ fontVariantNumeric: 'tabular-nums' }}>{(page - 1) * limit + index + 1}</td>
                      <td><input type="checkbox" aria-label={`Select ${p.name}`} checked={selectedIds.includes(p._id)}
                        onChange={e => setSelectedIds(ids => e.target.checked ? [...ids, p._id] : ids.filter(id => id !== p._id))} /></td>
                      <td style={{ fontWeight: 700 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 180 }}>
                          {p.images?.[0]?.url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={p.images[0].url} alt="" style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--line)', flexShrink: 0 }} />
                          ) : <span style={{ width: 44, height: 44, borderRadius: 8, background: 'rgb(var(--brand-50))', display: 'grid', placeItems: 'center', flexShrink: 0 }}><Icon name="image" size={18} /></span>}
                          <div style={{ minWidth: 0 }}>
                            <div>{p.name}</div>
                            {quickUploadId === p._id ? (
                              <span className="muted" style={{ fontSize: '.74rem', fontWeight: 500 }}>
                                Uploading… {quickUploadProgress}%
                              </span>
                            ) : (
                              <label className="textlink" style={{ fontSize: '.74rem', fontWeight: 600, cursor: 'pointer', display: 'inline-block', marginTop: 2 }}>
                                Quick upload images
                                <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" multiple
                                  aria-label={`Quick upload images for ${p.name}`} style={{ display: 'none' }}
                                  disabled={quickUploadId === p._id}
                                  onChange={e => { quickUpload(p, e.target.files); e.target.value = ''; }} />
                              </label>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="muted">{p.category?.name}</td>
                      <td className="muted" style={{ fontSize: '.8rem' }}>
                        {(p.ageGroups || []).join(', ') || <span className="badge badge-warning">No age groups</span>}
                      </td>
                      <td>{p.variantSummary?.count || 0}</td>
                      <td>{p.variantSummary?.totalStock || 0}</td>
                      <td>{p.isArchived ? <StatusBadge value="archived" /> : <StatusBadge value={p.isActive ? 'active' : 'inactive'} />}</td>
                      <td>
                        <div className="inline-actions" style={{ whiteSpace: 'nowrap' }}>
                          <Link href={`/admin/products/${p._id}`} className="textlink" style={{ fontSize: '.82rem' }}>Manage →</Link>
                          {!p.isArchived && (
                            <button type="button" disabled={busyId === p._id} onClick={() => productAction(p, 'toggle')}>
                              {p.isActive ? 'Deactivate' : 'Activate'}
                            </button>
                          )}
                          {p.isArchived
                            ? <button type="button" disabled={busyId === p._id} onClick={() => productAction(p, 'restore')}>Restore</button>
                            : <button type="button" disabled={busyId === p._id} onClick={() => productAction(p, 'archive')}>Archive</button>}
                          <button type="button" className="danger" disabled={busyId === p._id} onClick={() => productAction(p, 'delete')}>Delete</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="admin-toolbar" style={{ justifyContent: 'space-between', marginTop: 16, flexWrap: 'wrap', gap: 12 }}>
              <span className="muted" style={{ fontSize: '.82rem' }}>
                Showing {total ? (page - 1) * limit + 1 : 0}–{Math.min(page * limit, total)} of {total}
              </span>
              <div className="inline-actions">
                <button type="button" className="btn btn-outline btn-sm" disabled={page <= 1 || loading} onClick={() => setPage(p => p - 1)}>← Previous</button>
                <span className="muted" style={{ fontSize: '.85rem', fontWeight: 600 }}>Page {page} of {pages}</span>
                <button type="button" className="btn btn-outline btn-sm" disabled={page >= pages || loading} onClick={() => setPage(p => p + 1)}>Next →</button>
              </div>
            </div>
          </>
        )}
      </section>
    </AdminShell>
  );
}
