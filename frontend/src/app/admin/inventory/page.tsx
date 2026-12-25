'use client';
import { useEffect, useState } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { api, API_URL } from '@/lib/api';
import { EmptyState, Icon } from '@/components/ui';

export default function AdminInventoryPage() {
  const [movements, setMovements] = useState<any[]>([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [csvResult, setCsvResult] = useState<any>(null);

  const load = async () => {
    const [p, m] = await Promise.all([api('/admin/products?limit=100'), api('/admin/inventory/movements?limit=50')]);
    setMovements(m.movements || []);
    void p;
  };
  useEffect(() => { load().catch((e:any)=>setErr(e.message)); }, []);

  const adjust = async (variantId: string, newQuantity: number, reason: string) => {
    setErr(''); setMsg('');
    try { await api('/admin/inventory/adjust', { method:'POST', json:{ variantId, newQuantity, reason } }); setMsg('Stock adjusted.'); load(); }
    catch(e:any){ setErr(e.message); }
  };

  const uploadCsv = async (dryRun: boolean) => {
    if (!file) return setErr('Select a CSV file first.');
    setErr(''); setMsg('');
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch(`${API_URL}/admin/csv/import?dryRun=${dryRun}`, { method:'POST', body: fd, credentials:'include' });
    const data = await res.json();
    if (!res.ok) { setErr(data.message || 'CSV import failed'); setCsvResult(data); return; }
    setCsvResult(data); setMsg(dryRun ? 'CSV validated (dry run).' : 'CSV imported.'); if (!dryRun) load();
  };

  return (
    <AdminShell title="Inventory">
      {msg && <p className="notice notice--success">{msg}</p>}
      {err && <p className="notice notice--error">{err}</p>}

      <section className="panel">
        <div className="panel-head"><div><p className="eyebrow">Bulk updates</p><h2 style={{ marginTop: 6 }}>CSV product import</h2><p>Download the template, fill product/variant rows (SKU is the stable identifier), validate with dry run, then import.</p></div><Icon name="layers" size={20} /></div>
        <div className="admin-toolbar">
          <a className="btn btn-outline" href={`${API_URL}/admin/csv/template`} target="_blank" rel="noreferrer">Download CSV template</a>
          <input type="file" accept=".csv" onChange={e=>setFile(e.target.files?.[0] || null)} className="input" style={{ width: 'auto' }} />
          <button className="btn btn-outline" onClick={()=>uploadCsv(true)}>Validate (dry run)</button>
          <button className="btn btn-primary" onClick={()=>uploadCsv(false)}>Import CSV</button>
        </div>
        {csvResult && (
          <div style={{ marginTop: 18 }}>
            <p style={{ fontWeight: 700, fontSize: '.9rem' }}>Result: {csvResult.dryRun ? 'Dry run' : 'Import'}</p>
            <pre className="admin-code" style={{ marginTop: 8 }}>{JSON.stringify(csvResult.summary || csvResult, null, 2)}</pre>
            {csvResult.errors?.length > 0 && <p className="notice notice--error" style={{ marginTop: 10, fontSize: '.82rem' }}>Errors: {JSON.stringify(csvResult.errors.slice(0,10))}</p>}
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-head"><div><p className="eyebrow">Single SKU</p><h2 style={{ marginTop: 6 }}>Quick stock adjustment</h2><p>For precise variant management, open a product. Use this for quick adjustments by variant ID.</p></div><Icon name="box" size={20} /></div>
        <QuickAdjust onSubmit={adjust} />
      </section>

      <section className="panel">
        <div className="panel-head"><div><p className="eyebrow">Audit log</p><h2 style={{ marginTop: 6 }}>Recent inventory movements</h2></div><span className="badge badge-brand">{movements.length}</span></div>
        {movements.length === 0 ? (
          <EmptyState icon="box" title="No movements yet" description="Stock adjustments and orders will show up here." />
        ) : (
          <div className="table-scroll">
            <table className="admin-table">
              <thead><tr><th>Time</th><th>Product</th><th>SKU</th><th>Delta</th><th>Stock</th><th>Reason</th><th>Actor</th></tr></thead>
              <tbody>
                {movements.map((m:any) => (
                  <tr key={m._id}>
                    <td className="muted" style={{ whiteSpace: 'nowrap' }}>{new Date(m.createdAt).toLocaleString()}</td>
                    <td style={{ fontWeight: 600 }}>{m.product?.name}</td>
                    <td>{m.sku}</td>
                    <td><span className={`badge ${m.delta < 0 ? 'badge-danger' : 'badge-success'}`}>{m.delta > 0 ? `+${m.delta}` : m.delta}</span></td>
                    <td className="muted">{m.previousQuantity} → {m.newQuantity}</td>
                    <td className="muted">{m.reason}</td>
                    <td className="muted">{m.actor?.name || 'System'}</td>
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

function QuickAdjust({ onSubmit }: { onSubmit: (variantId: string, newQty: number, reason: string) => Promise<void> }) {
  const [variantId, setVariantId] = useState('');
  const [newQuantity, setNewQuantity] = useState(0);
  const [reason, setReason] = useState('');
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit(variantId, newQuantity, reason); }} className="form-grid cols-4" style={{ alignItems: 'end' }}>
      <div><label className="label" htmlFor="inv-vid">Variant ID</label><input id="inv-vid" className="input" placeholder="Variant ID" value={variantId} onChange={e=>setVariantId(e.target.value)} required /></div>
      <div><label className="label" htmlFor="inv-qty">New quantity</label><input id="inv-qty" className="input" type="number" placeholder="New quantity" value={newQuantity} onChange={e=>setNewQuantity(Number(e.target.value))} required /></div>
      <div><label className="label" htmlFor="inv-reason">Reason</label><input id="inv-reason" className="input" placeholder="Reason" value={reason} onChange={e=>setReason(e.target.value)} /></div>
      <button className="btn btn-primary" type="submit">Adjust stock</button>
    </form>
  );
}
