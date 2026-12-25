'use client';
import Link from 'next/link';
import { Icon } from '@/components/ui';

export function AuthFrame({ eyebrow, title, lead, children, footer }: {
  eyebrow: string; title: string; lead: string;
  children: React.ReactNode; footer?: React.ReactNode;
}) {
  return (
    <div className="auth-page">
      <div className="wrap auth-layout">
        <aside className="auth-aside">
          <Link href="/" className="auth-brand">shishu<span>van</span></Link>
          <div className="auth-aside-copy">
            <p className="eyebrow" style={{ color: '#fff' }}>Made for little beginnings</p>
            <h2 style={{ color: '#fff', marginTop: 18, fontSize: 'clamp(2.4rem, 4.4vw, 3.8rem)', maxWidth: '14ch' }}>
              Growing up, <span className="editorial" style={{ color: 'var(--accent)' }}>gently.</span>
            </h2>
            <p style={{ color: 'rgb(255 255 255 / .82)', marginTop: 18, maxWidth: '36ch', fontSize: '1rem' }}>
              Age-fit babycare essentials, thoughtfully chosen for every tiny milestone — from first cuddles to first steps.
            </p>
          </div>
          <div className="auth-perks">
            <div><Icon name="shield" size={18} /><span>Gentle, age-specific picks</span></div>
            <div><Icon name="gift" size={18} /><span>Gift wrap &amp; handwritten notes</span></div>
            <div><Icon name="truck" size={18} /><span>Tracked orders, every step</span></div>
          </div>
          <span className="auth-blob" aria-hidden="true" />
        </aside>

        <section className="auth-form-side">
          <div className="auth-form-card">
            <p className="eyebrow">{eyebrow}</p>
            <h1 style={{ fontSize: 'clamp(1.9rem, 3vw, 2.5rem)', marginTop: 12 }}>{title}</h1>
            <p className="muted" style={{ marginTop: 10, fontSize: '.95rem' }}>{lead}</p>
            {children}
            {footer && <div className="auth-footer">{footer}</div>}
          </div>
        </section>
      </div>
    </div>
  );
}
