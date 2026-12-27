'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AdminShell } from '@/components/AdminShell';
import { api, API_URL, formatINR, uploadFile } from '@/lib/api';
import { EmptyState, Icon } from '@/components/ui';

type InventorySummary = {
  totalProducts: number;
  totalVariants: number;
  totalStock: number;
  lowStock: number;
  outOfStock: number;
};

export default function AdminInventoryPage() {
  const [items, setItems] = useState<any[]>([]);
  const [movements, setMovements] = useState<any[]>([]);
  const [summary, setSummary] = useState<InventorySummary>({ totalProducts: 0, totalVariants: 0, totalStock: 0, lowStock: 0, outOfStock: 0 });
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [sort, setSort] = useState('sku_asc');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [productCsv, setProductCsv] = useState<File | null>(null);
  const [productCsvResult, setProductCsvResult] = useState<any>(null);
  const [inventoryCsv, setInventoryCsv] = useState<File | null>(null);
  const [inventoryCsvResult, setInventoryCsvResult] = useState<any>(null);
  const [csvBusy, setCsvBusy] = useState(false);

  const load = async () => {
    const query = new URLSearchParams({ q, status, sort, page: String(page), limit: '50' });
    const [inventory, movementData] = await Promise.all([
      api(`/admin/inventory?${query}`),
      api('/admin/inventory/movements?limit=50'),
    ]);
    setItems(inventory.items || []);
    setSummary(inventory.summary || {});
    setPage(inventory.page || 1);
    setPages(inventory.pages || 1);
    setMovements(movementData.movements || []);
  };

  useEffect(() => {
    const timer = setTimeout(() => { load().catch((error: any) => setErr(error.message)); }, 250);
    return () => clearTimeout(timer);
    // Load is intentionally called for each filter and page change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, status, sort, page]);

  const adjust = async (variantId: string, operation: 'add' | 'deduct' | 'set', quantity: number, reason: string) => {
    setErr(''); setMsg('');
    try {
      await api('/admin/inventory/adjust', { method: 'POST', json: { variantId, operation, quantity, reason } });
      setMsg('Stock updated and movement recorded.');
      await load();
    } catch (error: any) { setErr(error.message); }
  };

  const saveThreshold = async (variantId: string, lowStockThreshold: number) => {
    setErr(''); setMsg('');
    try {
      await api(`/admin/variants/${variantId}`, { method: 'PUT', json: { lowStockThreshold } });
      setMsg('Low-stock threshold saved.');
      await load();
    } catch (error: any) { setErr(error.message); }
  };

  const runCsv = async (dryRun: boolean, type: 'products' | 'inventory') => {
    const file = type === 'products' ? productCsv : inventoryCsv;
    if (!file) return setErr('Select a CSV file first.');
    setErr(''); setMsg(''); setCsvBusy(true);
    try {
      const path = type === 'products' ? `/admin/csv/import?dryRun=${dryRun}` : `/admin/inventory/import?dryRun=${dryRun}`;
      const result = await uploadFile<any>(path, file);
      if (type === 'products') setProductCsvResult(result);
      else setInventoryCsvResult(result);
      setMsg(dryRun ? 'CSV preview ready. Review row validation before importing.' : 'CSV import completed.');
      if (!dryRun) await load();
    } catch (error: any) { setErr(error.message); }
    finally { setCsvBusy(false); }
  };

  return (
    <AdminShell title="Inventory">
      {msg && <p className="notice notice--success" role="status">{msg}</p>}
      {err && <p className="notice notice--error" role="alert">{err}</p>}

      <section className="admin-kpis" aria-label="Inventory summary">
        <SummaryCard label="Products" value={summary.totalProducts || 0} />
        <SummaryCard label="Total stock" value={summary.totalStock || 0} />
        <SummaryCard label="Low stock variants" value={summary.lowStock || 0} />
        <SummaryCard label="Out of stock variants" value={summary.outOfStock || 0} />
      </section>

      <section className="panel">
        <div className="panel-head">
          <div><p className="eyebrow">Inventory controls</p><h2 style={{ marginTop: 6 }}>Stock by SKU</h2><p>Search products, filter stock status and sort quantities or prices.</p></div>
          <Icon name="box" size={20} />
        </div>
        <div className="admin-toolbar" style={{ marginBottom: 16 }}>
          <label className="sr-only" htmlFor="inventory-search">Search inventory</label>
          <input id="inventory-search" className="input" placeholder="Search product, category or SKU" value={q} onChange={event => { setPage(1); setQ(event.target.value); }} />
          <label className="sr-only" htmlFor="inventory-status">Filter stock status</label>
          <select id="inventory-status" className="select" value={status} onChange={event => { setPage(1); setStatus(event.target.value); }}>
            <option value="all">All stock</option><option value="in_stock">In stock</option><option value="low">Low stock</option><option value="out">Out of stock</option>
          </select>
          <label className="sr-only" htmlFor="inventory-sort">Sort inventory</label>
          <select id="inventory-sort" className="select" value={sort} onChange={event => setSort(event.target.value)}>
            <option value="sku_asc">SKU A–Z</option><option value="sku_desc">SKU Z–A</option>
            <option value="price_asc">Price low to high</option><option value="price_desc">Price high to low</option>
            <option value="stock_asc">Quantity low to high</option><option value="stock_desc">Quantity high to low</option>
          </select>
        </div>
        {items.length === 0 ? (
          <EmptyState icon="box" title="No inventory matches" description="Try a different search or stock filter." />
        ) : (
          <div className="table-scroll">
            <table className="admin-table">
              <thead><tr><th>Product / SKU</th><th>Category</th><th>Price</th><th>Quantity</th><th>Status</th><th>Stock operations</th></tr></thead>
              <tbody>{items.map((item: any) => (
                <InventoryRow key={item._id} item={item} onAdjust={adjust} onSaveThreshold={saveThreshold} />
              ))}</tbody>
            </table>
          </div>
        )}
        {pages > 1 && (
          <div className="admin-toolbar" style={{ justifyContent: 'space-between', marginTop: 14 }}>
            <span className="muted">Page {page} of {pages}</span>
            <div className="inline-actions">
              <button type="button" disabled={page <= 1} onClick={() => setPage(current => current - 1)}>Previous</button>
              <button type="button" disabled={page >= pages} onClick={() => setPage(current => current + 1)}>Next</button>
            </div>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-head">
          <div><p className="eyebrow">Bulk stock changes</p><h2 style={{ marginTop: 6 }}>Inventory CSV</h2><p>Use SKU and stock columns. Preview validates every row before applying any row updates.</p></div>
          <Icon name="layers" size={20} />
        </div>
        <div className="admin-toolbar">
          <a className="btn btn-outline" href={`${API_URL}/admin/inventory/export.csv`}>Export inventory CSV</a>
          <input aria-label="Inventory CSV file" type="file" accept=".csv,text/csv" className="input" style={{ width: 'auto' }} onChange={event => setInventoryCsv(event.target.files?.[0] || null)} />
          <button type="button" className="btn btn-outline" disabled={csvBusy || !inventoryCsv} onClick={() => runCsv(true, 'inventory')}>{csvBusy ? 'Working…' : 'Preview inventory import'}</button>
          <button type="button" className="btn btn-primary" disabled={csvBusy || !inventoryCsv} onClick={() => runCsv(false, 'inventory')}>{csvBusy ? 'Working…' : 'Import inventory'}</button>
        </div>
        <CsvResult result={inventoryCsvResult} />
      </section>

      <section className="panel">
        <div className="panel-head"><div><p className="eyebrow">Catalogue maintenance</p><h2 style={{ marginTop: 6 }}>Product and variant CSV</h2><p>Import complete product rows by SKU; category values may be names or slugs.</p></div><Icon name="layers" size={20} /></div>
        <div className="admin-toolbar">
          <a className="btn btn-outline" href={`${API_URL}/admin/csv/template`} target="_blank" rel="noreferrer">Download product template</a>
          <input aria-label="Product CSV file" type="file" accept=".csv,text/csv" className="input" style={{ width: 'auto' }} onChange={event => setProductCsv(event.target.files?.[0] || null)} />
          <button type="button" className="btn btn-outline" disabled={csvBusy || !productCsv} onClick={() => runCsv(true, 'products')}>{csvBusy ? 'Working…' : 'Preview product import'}</button>
          <button type="button" className="btn btn-primary" disabled={csvBusy || !productCsv} onClick={() => runCsv(false, 'products')}>{csvBusy ? 'Working…' : 'Import products'}</button>
        </div>
        <CsvResult result={productCsvResult} />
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
                {movements.map((movement: any) => (
                  <tr key={movement._id}>
                    <td className="muted" style={{ whiteSpace: 'nowrap' }}>{new Date(movement.createdAt).toLocaleString()}</td>
                    <td style={{ fontWeight: 600 }}>{movement.product?.name}</td>
                    <td>{movement.sku}</td>
                    <td><span className={`badge ${movement.delta < 0 ? 'badge-danger' : 'badge-success'}`}>{movement.delta > 0 ? `+${movement.delta}` : movement.delta}</span></td>
                    <td className="muted">{movement.previousQuantity} → {movement.newQuantity}</td>
                    <td className="muted">{movement.reason}</td>
                    <td className="muted">{movement.actor?.name || 'System'}</td>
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

function SummaryCard({ label, value }: { label: string; value: number }) {
  return <div className="admin-kpi"><p className="admin-kpi-label">{label}</p><p className="admin-kpi-value">{value.toLocaleString()}</p></div>;
}

function InventoryRow({ item, onAdjust, onSaveThreshold }: {
  item: any;
  onAdjust: (id: string, operation: 'add' | 'deduct' | 'set', quantity: number, reason: string) => Promise<void>;
  onSaveThreshold: (id: string, threshold: number) => Promise<void>;
}) {
  const [quantity, setQuantity] = useState(1);
  const [reason, setReason] = useState('');
  const [threshold, setThreshold] = useState(Number(item.lowStockThreshold || 0));
  const [validationError, setValidationError] = useState('');
  const stockStatus = item.stock <= 0 ? 'Out of stock' : item.stock <= item.lowStockThreshold ? 'Low stock' : 'In stock';
  const badge = item.stock <= 0 ? 'badge-danger' : item.stock <= item.lowStockThreshold ? 'badge-warning' : 'badge-success';

  const submit = async (operation: 'add' | 'deduct' | 'set') => {
    if (!Number.isInteger(quantity) || quantity < (operation === 'set' ? 0 : 1)) {
      setValidationError(operation === 'set' ? 'Enter a whole quantity of zero or more.' : 'Enter a whole quantity greater than zero.');
      return;
    }
    if (reason.trim().length < 2) {
      setValidationError('Enter a reason with at least two characters.');
      return;
    }
    setValidationError('');
    await onAdjust(item._id, operation, quantity, reason.trim());
    setReason('');
  };

  return (
    <tr>
      <td>{item.product?._id ? <Link href={`/admin/products/${item.product._id}`} style={{ fontWeight: 700 }}>{item.product.name}</Link> : <strong>Product unavailable</strong>}<span className="muted" style={{ display: 'block', marginTop: 4 }}>{item.sku} · {item.ageGroupLabel}</span></td>
      <td>{item.product?.category?.name || 'Uncategorized'}</td>
      <td>{formatINR(item.price)}</td>
      <td><strong>{item.stock}</strong><label className="muted" style={{ display: 'block', fontSize: '.78rem' }}>Low-stock threshold <input aria-label={`Low-stock threshold for ${item.sku}`} type="number" min="0" value={threshold} onChange={event => setThreshold(Number(event.target.value))} style={{ width: 72 }} /></label><button type="button" className="textlink" style={{ minHeight: 44 }} onClick={() => onSaveThreshold(item._id, threshold)}>Save threshold</button></td>
      <td><span className={`badge ${badge}`}>{stockStatus}</span></td>
      <td style={{ minWidth: 250 }}>
        <label className="sr-only" htmlFor={`quantity-${item._id}`}>Quantity for stock operation</label>
        <input id={`quantity-${item._id}`} className="input" type="number" min="0" value={quantity} onChange={event => setQuantity(Number(event.target.value))} style={{ maxWidth: 120, minHeight: 36 }} />
        <label className="sr-only" htmlFor={`reason-${item._id}`}>Reason for stock operation</label>
        <input id={`reason-${item._id}`} className="input" value={reason} onChange={event => setReason(event.target.value)} placeholder="Reason required" style={{ minHeight: 36, marginTop: 6 }} />
        {validationError && <p className="notice notice--error" role="alert" style={{ marginTop: 6 }}>{validationError}</p>}
        <div className="inline-actions" style={{ marginTop: 6 }}>
          <button type="button" style={{ minHeight: 44, padding: '8px 10px' }} onClick={() => submit('add')}>Add</button>
          <button type="button" style={{ minHeight: 44, padding: '8px 10px' }} onClick={() => submit('deduct')}>Deduct</button>
          <button type="button" style={{ minHeight: 44, padding: '8px 10px' }} onClick={() => submit('set')}>Set quantity</button>
        </div>
      </td>
    </tr>
  );
}

function CsvResult({ result }: { result: any }) {
  if (!result) return null;
  return (
    <div style={{ marginTop: 16 }}>
      <p className="admin-notif">
        {result.dryRun ? 'Preview' : 'Import'}: {result.summary?.totalRows} rows · Ready: {result.summary?.readyRows} · Imported: {result.summary?.importedRows} · Skipped: {result.summary?.skippedRows} · Failed: {result.summary?.failedRows}
      </p>
      {result.preview?.length > 0 && (
        <div className="table-scroll" style={{ marginTop: 10 }}>
          <table className="admin-table">
            <thead><tr><th>Row</th><th>SKU</th><th>Product</th><th>Current</th><th>New stock</th><th>Threshold</th></tr></thead>
            <tbody>{result.preview.map((row: any) => <tr key={row.row}><td>{row.row}</td><td>{row.variantSku || row.sku}</td><td>{row.productName || row.categoryName || '—'}</td><td>{row.previousStock ?? '—'}</td><td>{row.stock}</td><td>{row.lowStockThreshold ?? '—'}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      {result.errors?.length > 0 && <RowIssues title="Failed rows" rows={result.errors} />}
      {result.skipped?.length > 0 && <RowIssues title="Skipped rows" rows={result.skipped} />}
    </div>
  );
}

function RowIssues({ title, rows }: { title: string; rows: any[] }) {
  return (
    <div className="notice notice--error" style={{ marginTop: 10, flexDirection: 'column', gap: 5 }}>
      <strong>{title}</strong>
      <ul style={{ paddingLeft: 18, margin: 0 }}>{rows.slice(0, 20).map((row, index) => <li key={`${row.row}-${index}`}>Row {row.row}{row.sku ? ` (${row.sku})` : ''}: {row.message}</li>)}</ul>
    </div>
  );
}
