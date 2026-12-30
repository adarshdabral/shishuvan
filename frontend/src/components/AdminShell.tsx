'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Protected } from './Protected';
import { Icon, IconName } from './ui';
import { useSiteContent } from '@/lib/siteContent';

const links: { href: string; label: string; icon: IconName }[] = [
  { href: '/admin', label: 'Overview', icon: 'chart' },
  { href: '/admin/products', label: 'Products', icon: 'box' },
  { href: '/admin/categories', label: 'Categories', icon: 'layers' },
  { href: '/admin/inventory', label: 'Inventory', icon: 'grid' },
  { href: '/admin/reviews', label: 'Reviews', icon: 'star' },
  { href: '/admin/orders', label: 'Orders', icon: 'package' },
  { href: '/admin/customers', label: 'Customers', icon: 'users' },
  { href: '/admin/discounts', label: 'Discounts & Coupons', icon: 'tag' },
  { href: '/admin/settings', label: 'Settings', icon: 'settings' },
  { href: '/admin/users', label: 'Users & Access', icon: 'users' },
  { href: '/admin/cms', label: 'Content (CMS)', icon: 'image' },
];

export function AdminShell({ title, children }: { title: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const { home } = useSiteContent();
  const logoUrl = home.siteLinks.logoUrl;
  return (
    <Protected role="admin">
      <div className="admin-shell">
        <header className="admin-topbar">
          <div className="wrap admin-topbar-inner">
            <Link href="/" className="admin-logo" aria-label="ShishuVan home">
              {logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logoUrl} alt="" />
              ) : <>shishu<span>van</span> <em>studio</em></>}
            </Link>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span className="badge badge-brand">Admin</span>
              <Link href="/" className="btn btn-outline btn-sm">View storefront <Icon name="arrow" size={15} /></Link>
            </div>
          </div>
        </header>

        <div className="wrap admin-body">
          <div style={{ paddingTop: 28, paddingBottom: 14 }}>
            <nav className="breadcrumb" aria-label="Breadcrumb">
              <Link href="/admin">Admin</Link>
              <span aria-hidden="true">/</span>
              <span style={{ color: 'var(--ink)' }}>{title}</span>
            </nav>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, marginTop: 10 }}>
              <div>
                <p className="eyebrow">Store management</p>
                <h1 style={{ fontSize: 'clamp(1.9rem, 3.4vw, 2.7rem)', marginTop: 8 }}>{title}</h1>
              </div>
            </div>
          </div>

          <div className="admin-layout">
            <aside className="admin-sidebar">
              <nav aria-label="Admin navigation" className="admin-nav">
                {links.map(l => {
                  const active = pathname === l.href || (l.href !== '/admin' && pathname.startsWith(`${l.href}/`));
                  return (
                    <Link key={l.href} href={l.href} className={`admin-nav-link ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined}>
                      <Icon name={l.icon} size={18} />
                      <span>{l.label}</span>
                      {active && <span className="admin-nav-dot" />}
                    </Link>
                  );
                })}
              </nav>
              <div className="admin-sidebar-foot">
                <p style={{ fontWeight: 700, fontSize: '.82rem' }}>ShishuVan Studio</p>
                <p className="subtle" style={{ fontSize: '.74rem', marginTop: 4 }}>Prices, stock &amp; orders in one place.</p>
              </div>
            </aside>
            <main className="admin-content">{children}</main>
          </div>
        </div>
      </div>
    </Protected>
  );
}
