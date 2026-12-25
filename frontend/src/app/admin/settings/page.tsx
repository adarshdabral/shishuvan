'use client';
import { useEffect, useState } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { api } from '@/lib/api';
import { Icon, LoadingState } from '@/components/ui';

type Settings = {
  giftWrap: { enabled: boolean; price: number; label: string; description: string };
  customMessage: { enabled: boolean; price: number; maxLength: number; label: string; description: string };
};

const DEFAULT: Settings = {
  giftWrap: { enabled: true, price: 49, label: 'Gift wrap', description: 'Wrapped in soft tissue with a ribbon and a not-to-be-opened-by-cheerful label.' },
  customMessage: { enabled: true, price: 0, maxLength: 200, label: 'Custom message', description: 'A handwritten note tucked in with the order.' },
};

export default function AdminSettingsPage() {
  const [settings, setSettings] = useState<Settings>(DEFAULT);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    api('/admin/settings').then((r) => setSettings(r.settings)).catch((e: any) => setErr(e.message)).finally(() => setLoading(false));
  }, []);

  const setWrap = (patch: Partial<Settings['giftWrap']>) => setSettings((s) => ({ ...s, giftWrap: { ...s.giftWrap, ...patch } }));
  const setMessage = (patch: Partial<Settings['customMessage']>) => setSettings((s) => ({ ...s, customMessage: { ...s.customMessage, ...patch } }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setMsg(''); setSaving(true);
    try {
      const res = await api('/admin/settings', {
        method: 'PUT',
        json: {
          giftWrap: { enabled: !!settings.giftWrap.enabled, price: Number(settings.giftWrap.price) || 0, label: settings.giftWrap.label, description: settings.giftWrap.description },
          customMessage: { enabled: !!settings.customMessage.enabled, price: Number(settings.customMessage.price) || 0, maxLength: Number(settings.customMessage.maxLength) || 200, label: settings.customMessage.label, description: settings.customMessage.description },
        },
      });
      setSettings(res.settings);
      setMsg('Settings saved. Changes are live for the storefront immediately.');
    } catch (e: any) { setErr(e.message || 'Could not save settings'); }
    finally { setSaving(false); }
  };

  if (loading) return <AdminShell title="Settings"><LoadingState label="Loading settings…" /></AdminShell>;

  return (
    <AdminShell title="Settings">
      {msg && <p className="notice notice--success">{msg}</p>}
      {err && <p className="notice notice--error">{err}</p>}

      <form onSubmit={save} className="admin-stack">
        <section className="panel">
          <div className="panel-head" style={{ marginBottom: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <span className="empty-icon" style={{ width: 48, height: 48, borderRadius: 15, margin: 0, background: 'rgb(var(--blush-100))', color: 'rgb(var(--blush-600))' }}><Icon name="gift" size={22} /></span>
              <div>
                <p className="eyebrow">Gifting</p>
                <h2 style={{ marginTop: 5 }}>Gift wrap</h2>
                <p>Offer an optional wrap on the cart and checkout pages.</p>
              </div>
            </div>
            <label className="admin-check"><input type="checkbox" checked={!!settings.giftWrap.enabled} onChange={(e) => setWrap({ enabled: e.target.checked })} /> Enabled</label>
          </div>
          <div className="form-grid cols-2">
            <div><label className="label" htmlFor="set-wrap-label">Label</label><input id="set-wrap-label" className="input" maxLength={80} value={settings.giftWrap.label} onChange={(e) => setWrap({ label: e.target.value })} /></div>
            <div><label className="label" htmlFor="set-wrap-price">Price (₹)</label><input id="set-wrap-price" className="input" type="number" min={0} step={1} value={settings.giftWrap.price} onChange={(e) => setWrap({ price: Number(e.target.value) })} /></div>
            <div className="span-2"><label className="label" htmlFor="set-wrap-desc">Description</label><input id="set-wrap-desc" className="input" maxLength={300} value={settings.giftWrap.description} onChange={(e) => setWrap({ description: e.target.value })} /></div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head" style={{ marginBottom: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <span className="empty-icon" style={{ width: 48, height: 48, borderRadius: 15, margin: 0 }}><Icon name="edit" size={22} /></span>
              <div>
                <p className="eyebrow">Personal touch</p>
                <h2 style={{ marginTop: 5 }}>Custom message</h2>
                <p>Offer a handwritten note with the order. Set price to 0 to give it free.</p>
              </div>
            </div>
            <label className="admin-check"><input type="checkbox" checked={!!settings.customMessage.enabled} onChange={(e) => setMessage({ enabled: e.target.checked })} /> Enabled</label>
          </div>
          <div className="form-grid cols-2">
            <div><label className="label" htmlFor="set-msg-label">Label</label><input id="set-msg-label" className="input" maxLength={80} value={settings.customMessage.label} onChange={(e) => setMessage({ label: e.target.value })} /></div>
            <div><label className="label" htmlFor="set-msg-price">Price (₹)</label><input id="set-msg-price" className="input" type="number" min={0} step={1} value={settings.customMessage.price} onChange={(e) => setMessage({ price: Number(e.target.value) })} /></div>
            <div><label className="label" htmlFor="set-msg-max">Max length (characters)</label><input id="set-msg-max" className="input" type="number" min={1} max={500} value={settings.customMessage.maxLength} onChange={(e) => setMessage({ maxLength: Number(e.target.value) })} /></div>
            <div className="span-2"><label className="label" htmlFor="set-msg-desc">Description</label><input id="set-msg-desc" className="input" maxLength={300} value={settings.customMessage.description} onChange={(e) => setMessage({ description: e.target.value })} /></div>
          </div>
        </section>

        <div>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? <><span className="spinner" /> Saving…</> : <>Save settings <Icon name="check" size={17} /></>}</button>
        </div>
      </form>

      <p className="notice notice--warning">
        <Icon name="shield" size={18} style={{ flexShrink: 0, marginTop: 2 }} />
        <span>Prices shown to customers are enforced on the server at checkout from these settings, so changing a price here cannot be bypassed from the browser.</span>
      </p>
    </AdminShell>
  );
}
