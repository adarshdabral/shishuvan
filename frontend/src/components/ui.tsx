'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export type IconName =
  | 'search' | 'bag' | 'user' | 'menu' | 'close' | 'heart' | 'arrow' | 'chevron'
  | 'sparkle' | 'star' | 'gift' | 'shield' | 'truck' | 'leaf' | 'package'
  | 'tag' | 'settings' | 'image' | 'users' | 'bell' | 'layers' | 'home'
  | 'check' | 'plus' | 'minus' | 'trash' | 'edit' | 'printer' | 'filter'
  | 'grid' | 'chart' | 'clock' | 'box' | 'logout' | 'phone' | 'mail' | 'info'
  | 'eye' | 'eyeOff' | 'whatsapp' | 'instagram' | 'facebook';

const PATHS: Record<IconName, React.ReactNode> = {
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  bag: <><path d="M6 8h12l1 12H5L6 8Z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  menu: <><path d="M4 7h16M4 12h16M4 17h16" /></>,
  close: <><path d="M6 6l12 12M18 6 6 18" /></>,
  heart: <path d="M12 20s-7-4.4-9-8.5C1.4 8.2 3.2 5 6.5 5c2 0 3.7 1.1 5.5 3 1.8-1.9 3.5-3 5.5-3 3.3 0 5.1 3.2 3.5 6.5-2 4.1-9 8.5-9 8.5Z" />,
  arrow: <><path d="M4 12h16" /><path d="m14 6 6 6-6 6" /></>,
  chevron: <path d="m6 9 6 6 6-6" />,
  sparkle: <path d="M12 2.5 14.3 9.7 21.5 12l-7.2 2.3L12 21.5l-2.3-7.2L2.5 12l7.2-2.3L12 2.5Z" />,
  star: <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z" />,
  gift: <><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M5 12v9h14v-9M12 8v13" /><path d="M12 8S9.5 3 7 4.2C5.2 5 6.4 8 12 8Zm0 0s2.5-5 5-3.8C18.8 5 17.6 8 12 8Z" /></>,
  shield: <><path d="M12 3 4 6v6c0 5 3.4 8.4 8 9 4.6-.6 8-4 8-9V6l-8-3Z" /><path d="m9 12 2 2 4-4" /></>,
  truck: <><path d="M3 6h11v10H3zM14 9h4l3 3v4h-7V9Z" /><circle cx="7" cy="18" r="2" /><circle cx="18" cy="18" r="2" /></>,
  leaf: <><path d="M20 4C10 4 4 9 4 16a4 4 0 0 0 4 4c7 0 12-6 12-16Z" /><path d="M5 19c3-4 7-7 12-10" /></>,
  package: <><path d="M12 3 3 8v8l9 5 9-5V8l-9-5Z" /><path d="m3 8 9 5 9-5M12 13v8" /></>,
  tag: <><path d="M3 12V4h8l10 10-8 8L3 12Z" /><circle cx="7.5" cy="7.5" r="1.2" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1-2 2-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V20h-3v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1-2-2 .1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H4v-3h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1 2-2 .1.1a1.6 1.6 0 0 0 1.8.3H10a1.6 1.6 0 0 0 1-1.5V4h3v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1 2 2-.1.1a1.6 1.6 0 0 0-.3 1.8V10a1.6 1.6 0 0 0 1.5 1H21v3h-.1a1.6 1.6 0 0 0-1.5 1Z" /></>,
  image: <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8.5" cy="9" r="1.5" /><path d="m21 16-5-5L5 20" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2 20a7 7 0 0 1 14 0" /><path d="M16 5.5a3.5 3.5 0 0 1 0 6.5M18 14a6 6 0 0 1 4 6" /></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8Z" /><path d="M10 20a2 2 0 0 0 4 0" /></>,
  layers: <><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 13 9 5 9-5M3 17l9 5 9-5" /></>,
  home: <><path d="m3 10 9-7 9 7v10H3V10Z" /><path d="M9 20v-6h6v6" /></>,
  check: <path d="m5 12 5 5L20 7" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  trash: <><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" /></>,
  edit: <><path d="M4 20h4L20 8l-4-4L4 16v4Z" /><path d="m14 6 4 4" /></>,
  printer: <><path d="M6 9V3h12v6M6 18H4v-7h16v7h-2" /><rect x="6" y="14" width="12" height="7" rx="1" /></>,
  filter: <path d="M3 5h18l-7 8v6l-4 2v-8L3 5Z" />,
  grid: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
  chart: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  box: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18M9 15h3" /></>,
  logout: <><path d="M10 4H5v16h5M15 8l4 4-4 4M9 12h10" /></>,
  phone: <path d="M6 3h4l1.5 4-2 1.5a12 12 0 0 0 6 6L17 12.5l4 1.5v4a2 2 0 0 1-2 2A15 15 0 0 1 4 5a2 2 0 0 1 2-2Z" />,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>,
  eye: <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>,
  eyeOff: <><path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.4 0 10 7 10 7a14 14 0 0 1-3.1 3.8M6.2 6.2C3.6 8 2 12 2 12s3.6 7 10 7a10.5 10.5 0 0 0 3-.4" /></>,
  whatsapp: <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884" />,
  instagram: <><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><path d="M17.5 6.5h.01" /></>,
  facebook: <path d="M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647" />,
};

export function Icon({ name, size = 20, className = '', fill = false, style }: { name: IconName; size?: number; className?: string; fill?: boolean; style?: React.CSSProperties }) {
  const brandIcon = name === 'whatsapp' || name === 'facebook';
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill || brandIcon ? 'currentColor' : 'none'}
      stroke={brandIcon ? 'none' : 'currentColor'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
      className={className} style={style} aria-hidden="true" data-icon={name}>
      {PATHS[name]}
    </svg>
  );
}

export function PasswordField({ id, label, value, onChange, autoComplete, placeholder, required = true, minLength }: {
  id: string; label: string; value: string; onChange: (value: string) => void;
  autoComplete: string; placeholder?: string; required?: boolean; minLength?: number;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="password-field">
      <label className="label" htmlFor={id}>{label}</label>
      <div className="password-control">
        <input id={id} className="input" type={visible ? 'text' : 'password'} value={value}
          onChange={event => onChange(event.target.value)} required={required}
          minLength={minLength} placeholder={placeholder} autoComplete={autoComplete} />
        <button type="button" className="password-toggle" aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible} onClick={() => setVisible(show => !show)}>
          <Icon name={visible ? 'eyeOff' : 'eye'} size={19} />
        </button>
      </div>
    </div>
  );
}

/** Global scroll reveal observer — adds `.in` to `.reveal` as elements enter view. */
export function RevealObserver() {
  const pathname = usePathname();
  useEffect(() => {
    const els = Array.from(document.querySelectorAll('.reveal'));
    if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      els.forEach(el => el.classList.add('in'));
      return;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        // Reveal when in view, or when a fast scroll/anchor jump has already passed it
        if (entry.isIntersecting || entry.boundingClientRect.bottom < 0) {
          entry.target.classList.add('in');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -30px 0px' });
    els.forEach(el => io.observe(el));
    return () => io.disconnect();
  }, [pathname]);
  return null;
}

export function PageHero({ eyebrow, title, lead, breadcrumb, actions, children }: {
  eyebrow?: string; title: string; lead?: string;
  breadcrumb?: { label: string; href?: string }[];
  actions?: React.ReactNode; children?: React.ReactNode;
}) {
  return (
    <section className="page-hero">
      <div className="wrap page-hero-inner">
        {breadcrumb && (
          <nav className="breadcrumb" aria-label="Breadcrumb" style={{ marginBottom: 14 }}>
            {breadcrumb.map((b, i) => (
              <React.Fragment key={i}>
                {i > 0 && <span aria-hidden="true">/</span>}
                {b.href ? <Link href={b.href}>{b.label}</Link> : <span style={{ color: 'var(--ink)' }}>{b.label}</span>}
              </React.Fragment>
            ))}
          </nav>
        )}
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {lead && <p className="lead">{lead}</p>}
        {actions && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 22 }}>{actions}</div>}
        {children}
      </div>
    </section>
  );
}

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="loading-wrap" role="status" aria-live="polite">
      <span className="spinner" style={{ color: 'var(--primary)' }} />
      <span style={{ fontWeight: 600 }}>{label}</span>
    </div>
  );
}

export function EmptyState({ icon = 'package', title, description, action }: {
  icon?: IconName; title: string; description?: string; action?: React.ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon"><Icon name={icon} size={30} /></div>
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action && <div style={{ marginTop: 10 }}>{action}</div>}
    </div>
  );
}

export function StatusBadge({ value }: { value?: string }) {
  const s = (value || '').toLowerCase();
  let tone = 'badge-muted';
  if (['paid', 'delivered', 'active', 'in_stock', 'confirmed', 'approved'].includes(s)) tone = 'badge-success';
  else if (['archived'].includes(s)) tone = 'badge-muted';
  else if (['pending', 'pending_payment', 'processing', 'packed', 'shipped', 'out_for_delivery'].includes(s)) tone = 'badge-brand';
  else if (['low_stock', 'refund_pending', 'partially_refunded', 'returned'].includes(s)) tone = 'badge-warning';
  else if (['failed', 'cancelled', 'out_of_stock', 'inactive'].includes(s)) tone = 'badge-danger';
  return <span className={`badge ${tone}`} style={{ textTransform: 'capitalize' }}>{s.replace(/_/g, ' ') || '—'}</span>;
}

export function StarRow({ rating, size = 15 }: { rating: number; size?: number }) {
  return (
    <span aria-label={`${rating} out of 5 stars`} style={{ display: 'inline-flex', gap: 2, color: '#F4A63B' }}>
      {[1, 2, 3, 4, 5].map(n => <Icon key={n} name="star" size={size} fill={n <= rating} />)}
    </span>
  );
}

export function Toast({ message }: { message: string }) {
  return (
    <div className={`toast ${message ? 'show' : ''}`} role="status" aria-live="polite">{message}</div>
  );
}
