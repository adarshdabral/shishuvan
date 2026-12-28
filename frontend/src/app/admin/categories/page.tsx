'use client';
import { useEffect, useState } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { api, uploadFile } from '@/lib/api';
import { EmptyState, Icon } from '@/components/ui';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
const MAX_IMAGE_SIZE = 8 * 1024 * 1024;

export default function AdminCategoriesPage() {
  const [cats, setCats] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [image, setImage] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [uploading, setUploading] = useState(false);
  const [rowUploading, setRowUploading] = useState<string | null>(null);
  const load = async () => { const r = await api('/admin/categories'); setCats(r.categories || []); };
  useEffect(() => { load().catch((e:any)=>setErr(e.message)); }, []);

  const uploadNew = async (file: File | null) => {
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type)) { setErr('Choose a JPG, PNG, WebP, GIF or AVIF image.'); return; }
    if (file.size > MAX_IMAGE_SIZE) { setErr('Image must be 8 MB or smaller.'); return; }
    setUploading(true); setErr('');
    try { const res = await uploadFile('/admin/uploads/image', file); setImage(res.url); setMsg('Image uploaded.'); }
    catch (e:any) { setErr(e.message || 'Upload failed'); }
    finally { setUploading(false); }
  };
  const uploadRow = async (id: string, file: File | null) => {
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type)) { setErr('Choose a JPG, PNG, WebP, GIF or AVIF image.'); return; }
    if (file.size > MAX_IMAGE_SIZE) { setErr('Image must be 8 MB or smaller.'); return; }
    setRowUploading(id); setErr('');
    try {
      const res = await uploadFile('/admin/uploads/image', file);
      setCats(prev => prev.map(x => x._id === id ? { ...x, image: res.url } : x));
      setMsg('Image uploaded. Click Save to persist.');
    } catch (e:any) { setErr(e.message || 'Upload failed'); }
    finally { setRowUploading(null); }
  };

  const create = async (e: React.FormEvent) => { e.preventDefault(); setErr(''); try { await api('/admin/categories', { method:'POST', json:{ name, description, image, isActive:true } }); setName(''); setDescription(''); setImage(''); setMsg('Category created.'); load(); } catch(e:any){ setErr(e.message);} };
  const save = async (c:any) => { setErr(''); try { await api(`/admin/categories/${c._id}`, { method:'PUT', json:{ name:c.name, description:c.description, image:c.image || '', isActive:c.isActive } }); setMsg('Saved.'); load(); } catch(e:any){ setErr(e.message);} };
  const del = async (id:string) => { if(!confirm('Delete category?')) return; try { await api(`/admin/categories/${id}`, { method:'DELETE' }); load(); } catch(e:any){ setErr(e.message);} };

  return (
    <AdminShell title="Categories">
      {msg && <p className="notice notice--success">{msg}</p>}
      {err && <p className="notice notice--error">{err}</p>}

      <section className="panel">
        <div className="panel-head"><div><p className="eyebrow">New category</p><h2 style={{ marginTop: 6 }}>Add category</h2></div><Icon name="layers" size={20} /></div>
        <form onSubmit={create} className="form-grid cols-2">
          <div><label className="label" htmlFor="cat-name">Name</label><input id="cat-name" className="input" value={name} onChange={e=>setName(e.target.value)} required /></div>
          <div><label className="label" htmlFor="cat-desc">Description</label><input id="cat-desc" className="input" value={description} onChange={e=>setDescription(e.target.value)} /></div>
          <div className="span-2">
            <label className="label" htmlFor="cat-img">Image (optional, upload or URL)</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <input id="cat-img" className="input" style={{ flex: 1, minWidth: 220 }} value={image} onChange={e=>setImage(e.target.value)} placeholder="https://... or upload" />
              <label className="admin-upload">
                {uploading ? 'Uploading…' : 'Upload image'}
                <input type="file" accept={IMAGE_TYPES.join(',')} disabled={uploading} onChange={e=>{ uploadNew(e.target.files?.[0] || null); e.currentTarget.value = ''; }} />
              </label>
            </div>
            <div className="category-image-preview">
              {image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={image} alt="Category image" />
              ) : <div className="category-image-fallback" aria-label="No category image"><Icon name="layers" size={22} /></div>}
              {image && <button type="button" className="btn btn-outline btn-sm" onClick={() => setImage('')}>Remove image</button>}
            </div>
          </div>
          <div className="span-2"><button className="btn btn-primary" type="submit">Add category <Icon name="plus" size={16} /></button></div>
        </form>
      </section>

      <section className="panel">
        <div className="panel-head"><div><p className="eyebrow">Catalogue structure</p><h2 style={{ marginTop: 6 }}>Existing categories</h2></div><span className="badge badge-brand">{cats.length}</span></div>
        {cats.length === 0 ? (
          <EmptyState icon="layers" title="No categories yet" description="Add your first category above to organize the shop." />
        ) : (
          <div className="admin-stack" style={{ gap: 14 }}>
            {cats.map((c:any) => (
              <div key={c._id} className="form-grid cols-3" style={{ alignItems: 'center', paddingBottom: 14, borderBottom: '1px solid rgb(var(--line-rgb) / .7)' }}>
                <div><label className="label">Name</label><input className="input" value={c.name} onChange={e=>setCats(cats.map(x=>x._id===c._id?{...x,name:e.target.value}:x))} placeholder="Name" /></div>
                <div><label className="label">Description</label><input className="input" value={c.description||''} onChange={e=>setCats(cats.map(x=>x._id===c._id?{...x,description:e.target.value}:x))} placeholder="Description" /></div>
                <div>
                  <label className="label">Image</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input className="input" value={c.image||''} onChange={e=>setCats(cats.map(x=>x._id===c._id?{...x,image:e.target.value}:x))} placeholder="Image URL" />
                    <label className="admin-upload" style={{ paddingInline: 12 }}>
                      {rowUploading===c._id ? '…' : 'Upload'}
                      <input type="file" accept={IMAGE_TYPES.join(',')} disabled={!!rowUploading} onChange={e=>{ uploadRow(c._id, e.target.files?.[0] || null); e.currentTarget.value = ''; }} />
                    </label>
                  </div>
                  <div className="category-image-preview">
                    {c.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.image} alt="Category image" />
                    ) : <div className="category-image-fallback" aria-label="No category image"><Icon name="layers" size={22} /></div>}
                    {c.image && <button type="button" className="btn btn-outline btn-sm" onClick={()=>setCats(cats.map(x=>x._id===c._id?{...x,image:''}:x))}>Remove image</button>}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                  <label className="admin-check"><input type="checkbox" checked={!!c.isActive} onChange={e=>setCats(cats.map(x=>x._id===c._id?{...x,isActive:e.target.checked}:x))} /> Active</label>
                  <div className="inline-actions">
                    <button onClick={()=>save(c)}>Save</button>
                    <button className="danger" onClick={()=>del(c._id)}>Delete</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      <style jsx>{`
        .category-image-preview { display: flex; align-items: center; gap: 10px; margin-top: 10px; min-height: 64px; }
        .category-image-preview img, .category-image-fallback { width: 64px; height: 64px; border-radius: 12px; object-fit: cover; }
        .category-image-fallback { display: grid; place-items: center; color: rgb(var(--brand-700)); background: rgb(var(--brand-100)); }
      `}</style>
    </AdminShell>
  );
}
