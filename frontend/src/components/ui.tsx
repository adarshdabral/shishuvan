'use client';
import React, { useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export type IconName =
  | 'search' | 'bag' | 'user' | 'menu' | 'close' | 'heart' | 'arrow' | 'chevron'
  | 'sparkle' | 'star' | 'gift' | 'shield' | 'truck' | 'leaf' | 'package'
  | 'tag' | 'settings' | 'image' | 'users' | 'bell' | 'layers' | 'home'
  | 'check' | 'plus' | 'minus' | 'trash' | 'edit' | 'printer' | 'filter'
  | 'grid' | 'chart' | 'clock' | 'box' | 'logout' | 'phone' | 'mail' | 'info';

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
};

export function Icon({ name, size = 20, className = '', fill = false, style }: { name: IconName; size?: number; className?: string; fill?: boolean; style?: React.CSSProperties }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'}
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
      className={className} style={style} aria-hidden="true">
      {PATHS[name]}
    </svg>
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
  if (['paid', 'delivered', 'active', 'in_stock', 'confirmed'].includes(s)) tone = 'badge-success';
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
