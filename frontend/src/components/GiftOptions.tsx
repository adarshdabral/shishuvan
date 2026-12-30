'use client';
import { useEffect, useState } from 'react';
import { api, formatINR } from '@/lib/api';
import { Icon } from '@/components/ui';

type Extras = {
  giftWrap?: boolean;
  giftWrapCharge?: number;
  customMessage?: string;
  customMessageCharge?: number;
};

type PublicSettings = {
  giftWrap: { enabled: boolean; price: number; label: string; description: string };
  customMessage: { enabled: boolean; price: number; maxLength: number; label: string; description: string };
};

// Optional gift wrap and handwritten note. Prices always come from the server;
// this component only renders them and sends the customer's choices back.
export function GiftOptions({ cart, onCartChange, guest = false }: { cart: Extras; onCartChange: (cart: any) => void; guest?: boolean }) {
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [draft, setDraft] = useState(cart.customMessage || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    api('/catalog/settings').then((r) => setSettings(r.settings)).catch(() => {});
  }, []);

  const enabledWrap = !!settings?.giftWrap?.enabled;
  const enabledMessage = !!settings?.customMessage?.enabled;
  if (!settings || (!enabledWrap && !enabledMessage)) return null;

  const saveExtras = async (patch: { giftWrap?: boolean; customMessage?: string }) => {
    setBusy(true);
    setErr('');
    try {
      if (guest) {
        onCartChange({ ...cart, ...patch });
      } else {
        const res = await api('/cart/extras', { method: 'PUT', json: patch });
        onCartChange(res.cart);
      }
    } catch (e: any) {
      setErr(e.message || 'Could not save gift options');
    } finally {
      setBusy(false);
    }
  };

  const maxLength = settings.customMessage.maxLength || 200;
  const extrasTotal = (cart.giftWrapCharge || 0) + (cart.customMessageCharge || 0);

  return (
    <section className="card panel-pad" aria-label="Gift options">
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 6 }}>
        <span className="empty-icon" style={{ width: 46, height: 46, borderRadius: 15, flexShrink: 0, margin: 0, background: 'rgb(var(--blush-100))', color: 'rgb(var(--blush-600))' }}>
          <Icon name="gift" size={22} />
        </span>
        <div>
          <p className="eyebrow">The finishing touch</p>
          <h2 style={{ fontSize: '1.35rem', marginTop: 4 }}>Make it a gift</h2>
        </div>
      </div>
      <p className="muted" style={{ fontSize: '.9rem', marginTop: 8 }}>A little extra thought, added to your order.</p>

      {enabledWrap && (
        <label
          className="gift-option"
          style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginTop: 18, padding: 16, borderRadius: 16, border: `1.5px solid ${cart.giftWrap ? 'var(--primary)' : 'var(--line)'}`, background: cart.giftWrap ? 'rgb(var(--brand-50))' : '#fff', cursor: 'pointer', transition: 'border-color .2s, background .2s' }}
        >
          <input
            type="checkbox"
            checked={!!cart.giftWrap}
            disabled={busy}
            onChange={(e) => saveExtras({ giftWrap: e.target.checked })}
            style={{ marginTop: 3, width: 19, height: 19, accentColor: 'var(--primary)', flexShrink: 0 }}
          />
          <span style={{ flex: 1 }}>
            <span style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontWeight: 700 }}>
              <span>{settings.giftWrap.label}</span>
              <span style={{ color: 'rgb(var(--brand-700))' }}>{settings.giftWrap.price ? formatINR(settings.giftWrap.price) : 'Free'}</span>
            </span>
            <span className="muted" style={{ display: 'block', marginTop: 4, fontSize: '.86rem' }}>{settings.giftWrap.description}</span>
          </span>
        </label>
      )}

      {enabledMessage && (
        <div style={{ marginTop: 18 }}>
          <label className="label" htmlFor="gift-message">
            {settings.customMessage.label} {settings.customMessage.price > 0 && <span className="muted" style={{ fontWeight: 500 }}>({formatINR(settings.customMessage.price)})</span>}
          </label>
          {settings.customMessage.description && <p className="muted" style={{ fontSize: '.84rem', marginBottom: 8 }}>{settings.customMessage.description}</p>}
          <textarea
            id="gift-message"
            className="textarea"
            maxLength={maxLength}
            value={draft}
            disabled={busy}
            placeholder="Write a short note…"
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => {
              if (draft !== (cart.customMessage || '')) saveExtras({ customMessage: draft });
            }}
          />
          <p className="subtle" style={{ marginTop: 6, fontSize: '.76rem' }}>{draft.length}/{maxLength} characters · saved when you click away.</p>
        </div>
      )}

      {!!extrasTotal && (
        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderRadius: 14, background: 'rgb(var(--blush-50))', fontSize: '.9rem', fontWeight: 700 }}>
          <span>Gift extras added</span>
          <span>{formatINR(extrasTotal)}</span>
        </div>
      )}
      {busy && <p className="muted" style={{ marginTop: 10, fontSize: '.8rem', display: 'flex', alignItems: 'center', gap: 8 }}><span className="spinner" style={{ color: 'var(--primary)', width: 14, height: 14 }} /> Saving…</p>}
      {err && <p className="notice notice--error" style={{ marginTop: 10 }}>{err}</p>}
    </section>
  );
}
