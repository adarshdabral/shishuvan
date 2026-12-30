'use client';

import { useEffect, useState } from 'react';
import { AdminShell } from '@/components/AdminShell';
import HomepageEditor from '@/components/admin/HomepageEditor';
import { api, uploadFile } from '@/lib/api';
import { DEFAULT_HOME_CONTENT, useSiteContent, type HomeContent } from '@/lib/siteContent';
import { EmptyState, Icon } from '@/components/ui';

const cmsTypes = [
  { key: 'carousel', label: 'Carousel' },
  { key: 'faq', label: 'FAQs' },
  { key: 'testimonial', label: 'Testimonials' },
  { key: 'featured', label: 'Featured products' },
] as const;

type CmsType = typeof cmsTypes[number]['key'];
type CmsArea = 'homepage' | 'logo' | 'cta' | 'newsletter' | 'media' | CmsType;

const areas: { key: CmsArea; label: string; icon: 'home' | 'image' | 'layers' | 'info' | 'users' | 'shield' }[] = [
  { key: 'homepage', label: 'Homepage Sections', icon: 'home' },
  { key: 'logo', label: 'Logo Management', icon: 'image' },
  { key: 'cta', label: 'CTA Links Guide', icon: 'info' },
  { key: 'carousel', label: 'Carousel', icon: 'layers' },
  { key: 'faq', label: 'FAQs', icon: 'layers' },
  { key: 'testimonial', label: 'Testimonials', icon: 'layers' },
  { key: 'featured', label: 'Featured products', icon: 'layers' },
  { key: 'newsletter', label: 'Newsletter subscribers', icon: 'users' },
  { key: 'media', label: 'Asset health', icon: 'shield' },
];

const CTA_GUIDE = [
  { page: 'Homepage', purpose: 'Main storefront landing page', route: '/', instructions: 'Enter / for the home page.' },
  { page: 'Shop', purpose: 'Browse the full catalog', route: '/shop', instructions: 'Enter /shop in any existing CTA Link field.' },
  { page: 'Category shop', purpose: 'Filter the shop by a real category slug', route: '/shop?category=<category-slug>', instructions: 'Replace <category-slug> with the Category Slug from the Categories admin page.' },
  { page: 'Age-based shop', purpose: 'Filter by a catalog age label', route: '/shop?ageGroup=<age-label>', instructions: 'URL-encode spaces, for example 0-3 months becomes 0-3%20months.' },
  { page: 'Individual product', purpose: 'Open one product', route: '/product/[slug]', instructions: 'Replace [slug] with the product slug shown or managed in Products.' },
  { page: 'Cart', purpose: 'View the shopping bag', route: '/cart', instructions: 'Enter /cart.' },
  { page: 'Checkout', purpose: 'Begin checkout for the bag', route: '/checkout', instructions: 'Enter /checkout.' },
  { page: 'Account', purpose: 'View account and order history', route: '/account', instructions: 'Enter /account.' },
  { page: 'Account order', purpose: 'View one order', route: '/account/orders/[id]', instructions: 'Replace [id] with the MongoDB order ID.' },
  { page: 'Sign in', purpose: 'Open the login page', route: '/login', instructions: 'Enter /login.' },
  { page: 'Register', purpose: 'Create a customer account', route: '/register', instructions: 'Enter /register.' },
  { page: 'Our Story', purpose: 'Homepage story/brand chapter', route: '/#campaign', instructions: 'Use / for the full homepage or /#campaign to jump to the Brand Story section.' },
  { page: 'Growing stages', purpose: 'Jump to age stages on the homepage', route: '/#growing', instructions: 'Use /#growing to open the age-stage section.' },
  { page: 'FAQs', purpose: 'Jump to homepage FAQs', route: '/#faqs', instructions: 'Use /#faqs to jump to Frequently Asked Questions.' },
];

export default function AdminCmsPage() {
  const [area, setArea] = useState<CmsArea>('homepage');
  const [items, setItems] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [form, setForm] = useState<any>({});
  const [uploading, setUploading] = useState(false);
  const [rowUploading, setRowUploading] = useState<string | null>(null);
  const [logoDraft, setLogoDraft] = useState('');
  const [logoRevision, setLogoRevision] = useState(0);
  const [logoSaving, setLogoSaving] = useState(false);
  const [subscribers, setSubscribers] = useState<any[]>([]);
  const [mediaHealth, setMediaHealth] = useState<any>(null);
  const { refresh } = useSiteContent();

  useEffect(() => {
    if (area === 'newsletter') api('/admin/newsletter').then(r => setSubscribers(r.subscribers || [])).catch(e => setErr(e.message));
    if (area === 'media') api('/admin/media/health').then(setMediaHealth).catch(e => setErr(e.message));
  }, [area]);

  const isCmsType = (value: CmsArea): value is CmsType =>
    cmsTypes.some(type => type.key === value);
  const currentCmsType = isCmsType(area) ? area : null;

  const loadCms = async (type: CmsType) => {
    const r = await api(`/admin/cms/${type}`);
    setItems(r.items || []);
    if (type === 'featured') {
      const p = await api('/admin/products?limit=100');
      setProducts(p.products || []);
    }
  };

  useEffect(() => {
    setMsg('');
    setErr('');
    setForm({});
    if (currentCmsType) loadCms(currentCmsType).catch((e: any) => setErr(e.message));
  }, [area]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (area !== 'logo') return;
    api('/admin/home-content')
      .then((data: any) => {
        const content = { ...DEFAULT_HOME_CONTENT, ...(data.content || {}) };
        setLogoDraft(content.siteLinks?.logoUrl || '');
        setLogoRevision(data.revision || 0);
      })
      .catch((e: any) => setErr(e.message));
  }, [area]);

  const uploadToField = async (file: File | null, onUrl: (url: string) => void) => {
    if (!file) return;
    setErr('');
    setUploading(true);
    try {
      const res = await uploadFile('/admin/uploads/image', file);
      onUrl(res.path || res.url);
      setMsg('Image uploaded.');
    } catch (e: any) {
      setErr(e.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const uploadRowImage = async (itemId: string, file: File | null, field: string) => {
    if (!file) return;
    setErr('');
    setRowUploading(itemId + field);
    try {
      const res = await uploadFile('/admin/uploads/image', file);
      setItems(prev => prev.map(x => x._id === itemId ? { ...x, [field]: res.path || res.url } : x));
      setMsg('Image uploaded. Click Save to persist.');
    } catch (e: any) {
      setErr(e.message || 'Upload failed');
    } finally {
      setRowUploading(null);
    }
  };

  const saveLogo = async () => {
    setLogoSaving(true);
    setErr('');
    setMsg('');
    try {
      const data = await api('/admin/home-content');
      const content: HomeContent = {
        ...DEFAULT_HOME_CONTENT,
        ...(data.content || {}),
        siteLinks: {
          ...DEFAULT_HOME_CONTENT.siteLinks,
          ...(data.content?.siteLinks || {}),
          logoUrl: logoDraft,
        },
      };
      const saved = await api('/admin/home-content', {
        method: 'PUT',
        json: { content, revision: logoRevision || data.revision || 0 },
      });
      setLogoRevision(saved.revision);
      await refresh();
      setMsg(logoDraft ? 'Logo uploaded and saved.' : 'Logo removed. Text fallback is active.');
    } catch (e: any) {
      setErr(e.status === 409
        ? 'The homepage changed in another tab. Reload Logo Management and try again.'
        : e.message || 'Save failed');
    } finally {
      setLogoSaving(false);
    }
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentCmsType) return;
    setErr('');
    setMsg('');
    try {
      await api(`/admin/cms/${currentCmsType}`, { method: 'POST', json: form });
      setForm({});
      setMsg('Created.');
      loadCms(currentCmsType);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const save = async (item: any) => {
    if (!currentCmsType) return;
    const allowed = ['title', 'subtitle', 'imageUrl', 'ctaText', 'ctaLink', 'question', 'answer', 'customerName', 'message', 'rating', 'avatarUrl', 'sortOrder', 'isActive'];
    const payload: any = {};
    for (const key of allowed) if (item[key] !== undefined) payload[key] = item[key];
    if (item.product !== undefined) payload.product = typeof item.product === 'object' ? item.product?._id : item.product;
    setErr('');
    setMsg('');
    try {
      await api(`/admin/cms/${currentCmsType}/${item._id}`, { method: 'PUT', json: payload });
      setMsg('Saved.');
      loadCms(currentCmsType);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const del = async (id: string) => {
    if (!currentCmsType || !confirm('Delete item?')) return;
    await api(`/admin/cms/${currentCmsType}/${id}`, { method: 'DELETE' });
    loadCms(currentCmsType);
  };

  const copyRoute = async (route: string) => {
    try {
      await navigator.clipboard.writeText(route);
      setMsg(`Copied ${route}`);
    } catch {
      setErr('Could not copy the route. Select it and copy manually.');
    }
  };

  return (
    <AdminShell title="Content (CMS)">
      {msg && <p className="notice notice--success">{msg}</p>}
      {err && <p className="notice notice--error">{err}</p>}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 18 }} role="tablist" aria-label="CMS sections">
        {areas.map(item => (
          <button key={item.key} type="button" role="tab" aria-selected={area === item.key}
            className={`chip soft ${area === item.key ? 'active' : ''}`} onClick={() => setArea(item.key)}>
            <Icon name={item.icon} size={14} /> {item.label}
          </button>
        ))}
      </div>

      {area === 'homepage' && <HomepageEditor embedded />}

      {area === 'logo' && (
        <section className="panel">
          <div className="panel-head">
            <div><p className="eyebrow">Store identity</p><h2 style={{ marginTop: 6 }}>Logo Management</h2></div>
            <Icon name="image" size={20} />
          </div>
          <div className="form-grid cols-2">
            <div className="span-2">
              <label className="label" htmlFor="site-logo">Logo image</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <input id="site-logo" className="input" style={{ flex: 1, minWidth: 220 }}
                  value={logoDraft} onChange={e => setLogoDraft(e.target.value)}
                  placeholder="/uploads/logo.png or https://..." />
                <label className="admin-upload">
                  {uploading ? 'Uploading…' : 'Upload logo'}
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                    disabled={uploading}
                    onChange={e => uploadToField(e.target.files?.[0] || null, setLogoDraft)} />
                </label>
              </div>
              <p className="muted" style={{ fontSize: '.82rem', marginTop: 8 }}>
                <strong>Logo size:</strong> recommended <strong>360 × 84 px</strong> (transparent PNG or WebP at 2× for sharp display); the header shows it at up to <strong>180 × 42 px</strong>. JPG, PNG, WebP, GIF or AVIF, max <strong>8 MB</strong>. SVG is not accepted.
              </p>
            </div>
            {logoDraft && (
              <div className="span-2 image-field-preview">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logoDraft} alt="Saved logo preview" className="preview-thumb" />
              </div>
            )}
            <div className="span-2 inline-actions">
              <button type="button" className="btn btn-primary" disabled={logoSaving} onClick={saveLogo}>
                {logoSaving ? 'Saving…' : 'Save logo'}
              </button>
              {logoDraft && (
                <button type="button" className="btn btn-outline" disabled={logoSaving} onClick={() => setLogoDraft('')}>
                  Remove logo
                </button>
              )}
            </div>
          </div>
          <p className="muted" style={{ marginTop: 14 }}>When no logo is saved, ShishuVan’s text fallback is shown in the storefront header, mobile menu, footer and admin header.</p>
        </section>
      )}

      {area === 'cta' && (
        <section className="panel">
          <div className="panel-head">
            <div><p className="eyebrow">Reference manual</p><h2 style={{ marginTop: 6 }}>CTA Links Guide</h2></div>
            <Icon name="info" size={20} />
          </div>
          <p className="muted">Use these exact Next.js routes in existing CTA Link fields. This guide is read-only; it does not manage links or create routes.</p>
          <div className="admin-table-wrap" style={{ marginTop: 16 }}>
            <table className="admin-table">
              <thead><tr><th>Page / purpose</th><th>Correct URL</th><th>Instructions</th></tr></thead>
              <tbody>
                {CTA_GUIDE.map(row => (
                  <tr key={row.route}>
                    <td><strong>{row.page}</strong><div className="muted" style={{ fontSize: '.78rem', marginTop: 3 }}>{row.purpose}</div></td>
                    <td>
                      <code style={{ wordBreak: 'break-word' }}>{row.route}</code>
                      <button type="button" className="btn btn-outline btn-sm" style={{ marginLeft: 8 }}
                        onClick={() => copyRoute(row.route)}>Copy</button>
                    </td>
                    <td>{row.instructions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {area === 'newsletter' && (
        <section className="panel">
          <div className="panel-head"><div><p className="eyebrow">Consent-based opt-ins</p><h2 style={{ marginTop: 6 }}>Newsletter subscribers</h2></div><Icon name="users" size={20} /></div>
          {subscribers.length === 0 ? <EmptyState icon="users" title="No subscribers yet" description="Customers who opt in on the homepage will appear here." /> : (
            <div className="table-scroll"><table className="admin-table">
              <thead><tr><th>Email</th><th>Consent</th><th>Source</th><th>Subscribed</th></tr></thead>
              <tbody>{subscribers.map((s: any) => (
                <tr key={s._id}><td style={{ fontWeight: 600 }}>{s.email}</td><td>Yes</td><td className="muted">{s.source}</td><td className="muted">{new Date(s.createdAt).toLocaleDateString()}</td></tr>
              ))}</tbody>
            </table></div>
          )}
        </section>
      )}

      {area === 'media' && (
        <section className="panel">
          <div className="panel-head"><div><p className="eyebrow">Media reliability</p><h2 style={{ marginTop: 6 }}>Asset health</h2><p className="muted" style={{ fontSize: '.84rem' }}>Storage mode: <strong>{mediaHealth?.mode || '…'}</strong> · {mediaHealth?.total ?? 0} referenced uploads · {mediaHealth?.missing?.length ?? 0} missing locally.</p></div><Icon name="shield" size={20} /></div>
          {!mediaHealth ? <p className="muted">Checking uploads…</p> : mediaHealth.missing.length === 0 ? (
            <p className="notice notice--success">All referenced uploaded images are available{mediaHealth.mode === 'r2' ? ' (R2 storage mode)' : ''}.</p>
          ) : (
            <div className="notice notice--warning" style={{ flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
              <strong>{mediaHealth.missing.length} uploaded image(s) are missing from local storage.</strong>
              <p className="muted" style={{ fontSize: '.82rem' }}>In production configure MEDIA_STORAGE=r2 and run <code>node backend/scripts/syncUploadsToR2.js</code> to migrate existing files. Storefront images use a safe fallback until repaired.</p>
              <ul style={{ paddingLeft: 18, margin: 0, fontSize: '.82rem' }}>
                {mediaHealth.missing.slice(0, 20).map((m: any) => <li key={m.url}><code>{m.url}</code> — {m.owners.join(', ')}</li>)}
              </ul>
            </div>
          )}
        </section>
      )}

      {currentCmsType && (
        <>
          <section className="panel">
            <div className="panel-head"><div><p className="eyebrow">New entry</p><h2 style={{ marginTop: 6 }}>Add {cmsTypes.find(t => t.key === currentCmsType)?.label}</h2></div><Icon name="image" size={20} /></div>
            <form onSubmit={create} className="form-grid cols-2">
              {currentCmsType === 'carousel' && <>
                <div><label className="label" htmlFor="cms-title">Title</label><input id="cms-title" className="input" value={form.title || ''} onChange={e => setForm({ ...form, title: e.target.value })} /></div>
                <div><label className="label" htmlFor="cms-subtitle">Subtitle</label><input id="cms-subtitle" className="input" value={form.subtitle || ''} onChange={e => setForm({ ...form, subtitle: e.target.value })} /></div>
                <div className="span-2">
                  <label className="label" htmlFor="cms-image">Image</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                    <input id="cms-image" className="input" style={{ flex: 1, minWidth: 220 }} value={form.imageUrl || ''} onChange={e => setForm({ ...form, imageUrl: e.target.value })} required />
                    <label className="admin-upload">{uploading ? 'Uploading…' : 'Upload image'}<input type="file" accept="image/*" disabled={uploading} onChange={e => uploadToField(e.target.files?.[0] || null, url => setForm((f: any) => ({ ...f, imageUrl: url })))} /></label>
                  </div>
                  {form.imageUrl && <img src={form.imageUrl} alt="Preview" className="preview-thumb" />}
                </div>
                <div><label className="label" htmlFor="cms-cta-text">CTA text</label><input id="cms-cta-text" className="input" value={form.ctaText || ''} onChange={e => setForm({ ...form, ctaText: e.target.value })} /></div>
                <div><label className="label" htmlFor="cms-cta-link">CTA link</label><input id="cms-cta-link" className="input" value={form.ctaLink || ''} onChange={e => setForm({ ...form, ctaLink: e.target.value })} /></div>
              </>}
              {currentCmsType === 'faq' && <>
                <div className="span-2"><label className="label" htmlFor="cms-q">Question</label><input id="cms-q" className="input" value={form.question || ''} onChange={e => setForm({ ...form, question: e.target.value })} required /></div>
                <div className="span-2"><label className="label" htmlFor="cms-a">Answer</label><textarea id="cms-a" className="textarea" value={form.answer || ''} onChange={e => setForm({ ...form, answer: e.target.value })} required /></div>
              </>}
              {currentCmsType === 'testimonial' && <>
                <div><label className="label" htmlFor="cms-cust">Customer name</label><input id="cms-cust" className="input" value={form.customerName || ''} onChange={e => setForm({ ...form, customerName: e.target.value })} required /></div>
                <div><label className="label" htmlFor="cms-rating">Rating (1-5)</label><input id="cms-rating" className="input" type="number" min={1} max={5} value={form.rating || 5} onChange={e => setForm({ ...form, rating: Number(e.target.value) })} /></div>
                <div className="span-2"><label className="label" htmlFor="cms-role">Title / role</label><input id="cms-role" className="input" value={form.title || ''} onChange={e => setForm({ ...form, title: e.target.value })} /></div>
                <div className="span-2"><label className="label" htmlFor="cms-avatar">Avatar</label><div style={{ display: 'flex', gap: 10 }}><input id="cms-avatar" className="input" style={{ flex: 1 }} value={form.avatarUrl || ''} onChange={e => setForm({ ...form, avatarUrl: e.target.value })} /><label className="admin-upload">{uploading ? 'Uploading…' : 'Upload'}<input type="file" accept="image/*" disabled={uploading} onChange={e => uploadToField(e.target.files?.[0] || null, url => setForm((f: any) => ({ ...f, avatarUrl: url })))} /></label></div></div>
                <div className="span-2"><label className="label" htmlFor="cms-msg">Message</label><textarea id="cms-msg" className="textarea" value={form.message || ''} onChange={e => setForm({ ...form, message: e.target.value })} required /></div>
              </>}
              {currentCmsType === 'featured' && (
                <div className="span-2"><label className="label" htmlFor="cms-product">Select product</label><select id="cms-product" className="select" value={form.product || ''} onChange={e => setForm({ ...form, product: e.target.value })} required><option value="">Select a product</option>{products.map((p: any) => <option key={p._id} value={p._id}>{p.name}</option>)}</select></div>
              )}
              <div><label className="label" htmlFor="cms-sort">Sort order</label><input id="cms-sort" className="input" type="number" value={form.sortOrder || 0} onChange={e => setForm({ ...form, sortOrder: Number(e.target.value) })} /></div>
              <div style={{ display: 'flex', alignItems: 'end' }}><label className="admin-check" style={{ paddingBottom: 12 }}><input type="checkbox" checked={form.isActive !== false} onChange={e => setForm({ ...form, isActive: e.target.checked })} /> Active</label></div>
              <div className="span-2"><button className="btn btn-primary" type="submit">Add <Icon name="plus" size={16} /></button></div>
            </form>
          </section>

          <section className="panel">
            <div className="panel-head"><div><p className="eyebrow">Manage entries</p><h2 style={{ marginTop: 6 }}>{cmsTypes.find(t => t.key === currentCmsType)?.label}</h2></div><span className="badge badge-brand">{items.length}</span></div>
            {items.length === 0 ? <EmptyState icon="layers" title="No entries yet" description="Add your first item using the form above." /> : (
              <div className="admin-stack" style={{ gap: 14 }}>
                {items.map((item: any) => (
                  <div key={item._id} className="cms-row">
                    {currentCmsType === 'carousel' && <div className="form-grid cols-2">
                      <div><label className="label">Title</label><input className="input" value={item.title || ''} onChange={e => setItems(items.map(x => x._id === item._id ? { ...x, title: e.target.value } : x))} /></div>
                      <div><label className="label">Subtitle</label><input className="input" value={item.subtitle || ''} onChange={e => setItems(items.map(x => x._id === item._id ? { ...x, subtitle: e.target.value } : x))} /></div>
                      <div className="span-2"><label className="label">Image</label><div style={{ display: 'flex', gap: 8 }}><input className="input" style={{ flex: 1 }} value={item.imageUrl || ''} onChange={e => setItems(items.map(x => x._id === item._id ? { ...x, imageUrl: e.target.value } : x))} /><label className="admin-upload">{rowUploading === item._id + 'imageUrl' ? 'Uploading…' : 'Upload'}<input type="file" accept="image/*" disabled={!!rowUploading} onChange={e => uploadRowImage(item._id, e.target.files?.[0] || null, 'imageUrl')} /></label></div>{item.imageUrl && <img src={item.imageUrl} alt="Preview" className="preview-thumb" />}</div>
                      <div><label className="label">CTA text</label><input className="input" value={item.ctaText || ''} onChange={e => setItems(items.map(x => x._id === item._id ? { ...x, ctaText: e.target.value } : x))} /></div>
                      <div><label className="label">CTA link</label><input className="input" value={item.ctaLink || ''} onChange={e => setItems(items.map(x => x._id === item._id ? { ...x, ctaLink: e.target.value } : x))} /></div>
                    </div>}
                    {currentCmsType === 'faq' && <div className="form-grid"><div><label className="label">Question</label><input className="input" value={item.question || ''} onChange={e => setItems(items.map(x => x._id === item._id ? { ...x, question: e.target.value } : x))} /></div><div><label className="label">Answer</label><textarea className="textarea" value={item.answer || ''} onChange={e => setItems(items.map(x => x._id === item._id ? { ...x, answer: e.target.value } : x))} /></div></div>}
                    {currentCmsType === 'testimonial' && <div className="form-grid cols-2"><div><label className="label">Customer name</label><input className="input" value={item.customerName || ''} onChange={e => setItems(items.map(x => x._id === item._id ? { ...x, customerName: e.target.value } : x))} /></div><div><label className="label">Rating</label><input className="input" type="number" min={1} max={5} value={item.rating || 5} onChange={e => setItems(items.map(x => x._id === item._id ? { ...x, rating: Number(e.target.value) } : x))} /></div><div className="span-2"><label className="label">Title / role</label><input className="input" value={item.title || ''} onChange={e => setItems(items.map(x => x._id === item._id ? { ...x, title: e.target.value } : x))} /></div><div className="span-2"><label className="label">Message</label><textarea className="textarea" value={item.message || ''} onChange={e => setItems(items.map(x => x._id === item._id ? { ...x, message: e.target.value } : x))} /></div></div>}
                    {currentCmsType === 'featured' && <div><p style={{ fontWeight: 700 }}>{item.product?.name || 'Product'}</p><p className="muted" style={{ fontSize: '.84rem' }}>{item.product?.category?.name}</p></div>}
                    <div className="cms-row-foot">
                      <label className="admin-check"><input type="checkbox" checked={!!item.isActive} onChange={e => setItems(items.map(x => x._id === item._id ? { ...x, isActive: e.target.checked } : x))} /> Active</label>
                      <label className="muted" style={{ fontSize: '.84rem', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 8 }}>Sort<input className="input" style={{ width: 78, minHeight: 36, padding: '6px 10px' }} type="number" value={item.sortOrder || 0} onChange={e => setItems(items.map(x => x._id === item._id ? { ...x, sortOrder: Number(e.target.value) } : x))} /></label>
                      <div className="inline-actions" style={{ marginLeft: 'auto' }}><button onClick={() => save(item)}>Save</button><button className="danger" onClick={() => del(item._id)}>Delete</button></div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </AdminShell>
  );
}
