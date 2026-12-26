'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { useSiteContent } from '@/lib/siteContent';
import { Icon } from './ui';

const AGE_LINKS = ['0-3 months', '3-6 months', '6-12 months', '1-2 years', '2-6 months', '3-4 years'];
const COLLECTION_LINKS = [
  { label: 'Newborn Essentials', href: '/shop?ageGroup=0-3%20months', img: '/images/ref/col-newborn.webp' },
  { label: 'Everyday Kidswear', href: '/shop?category=baby-clothing', img: '/images/ref/col-everyday.webp' },
  { label: 'Party Collection', href: '/shop?category=baby-clothing', img: '/images/ref/col-party.png' },
  { label: 'Feeding & Care', href: '/shop?category=feeding-essentials', img: '/images/ref/prod-romper.webp' },
];

export function Header() {
  const { user, loading, logout } = useAuth();
  const { home } = useSiteContent();
  const links = home.siteLinks;
  const router = useRouter();
  const pathname = usePathname();
  const [mega, setMega] = useState<'shop' | 'age' | 'collections' | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [cartCount, setCartCount] = useState(0);
  const [categories, setCategories] = useState<any[]>([]);
  const [ages, setAges] = useState<string[]>(AGE_LINKS);
  const navRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api('/catalog/filters/meta').then((m) => {
      if (Array.isArray(m?.ageGroups) && m.ageGroups.length) {
        setAges(m.ageGroups.map((a: any) => a.label));
      }
    }).catch(() => {});
    api('/catalog/categories').then((c) => setCategories(c.categories || [])).catch(() => {});
  }, []);

  useEffect(() => { setMega(null); setMenuOpen(false); setAccountOpen(false); }, [pathname]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMega(null); setMenuOpen(false); setAccountOpen(false); } };
    const onClick = (e: MouseEvent) => { if (navRef.current && !navRef.current.contains(e.target as Node)) { setMega(null); setAccountOpen(false); } };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onClick); };
  }, []);

  useEffect(() => {
    let alive = true;
    async function loadCart() {
      if (!user || user.role !== 'customer') { if (alive) setCartCount(0); return; }
      try {
        const res = await api('/cart');
        const n = (res.cart?.items || []).reduce((a: number, i: any) => a + (i.quantity || 0), 0);
        if (alive) setCartCount(n);
      } catch { if (alive) setCartCount(0); }
    }
    loadCart();
    const t = setInterval(loadCart, 15000);
    return () => { alive = false; clearInterval(t); };
  }, [user, pathname]);

  const gate = (dest: string) => {
    setMega(null); setMenuOpen(false);
    if (loading) return;
    router.push(user ? dest : `/login?next=${encodeURIComponent(dest)}`);
  };
  const gateClick = (dest: string) => (e: React.MouseEvent) => { e.preventDefault(); gate(dest); };
  const isAdminArea = pathname.startsWith('/admin');

  return (
    <>
      <div className="announcement-bar">
        <div className="wrap" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          {links.announcement.text && <span>✦ &nbsp;{links.announcement.text}</span>}
          {links.announcement.secondary && <span className="ann-hide-sm">{links.announcement.secondary}</span>}
          {links.whatsappUrl && (
            <a href={links.whatsappUrl} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Icon name="phone" size={13} /> {links.announcement.chatLabel || 'Chat with us'}
            </a>
          )}
        </div>
      </div>

      <header className="site-header" ref={navRef}>
        <div className="hbar wrap">
          <button className="iconbtn burger" aria-label="Open menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(v => !v)}>
            <Icon name={menuOpen ? 'close' : 'menu'} size={22} />
          </button>

          <Link className="logo" href="/" aria-label="ShishuVan home">
            Shishu<span>Van</span><i className="logo-star">✦</i>
          </Link>

          <nav className="main-nav" aria-label="Primary">
            <Link href="/#growing" onMouseEnter={() => setMega(null)}>Our Story</Link>
            <button className={`nav-trigger ${mega === 'shop' ? 'open' : ''}`} aria-expanded={mega === 'shop'}
              onMouseEnter={() => setMega('shop')} onClick={() => setMega(mega === 'shop' ? null : 'shop')}>
              Shop by Category <Icon name="chevron" size={15} />
            </button>
            <button className={`nav-trigger ${mega === 'age' ? 'open' : ''}`} aria-expanded={mega === 'age'}
              onMouseEnter={() => setMega('age')} onClick={() => setMega(mega === 'age' ? null : 'age')}>
              Shop by Age <Icon name="chevron" size={15} />
            </button>
            <button className={`nav-trigger ${mega === 'collections' ? 'open' : ''}`} aria-expanded={mega === 'collections'}
              onMouseEnter={() => setMega('collections')} onClick={() => setMega(mega === 'collections' ? null : 'collections')}>
              Collections <Icon name="chevron" size={15} />
            </button>
            <a href="/shop" onClick={gateClick('/shop')} onMouseEnter={() => setMega(null)}>All Products</a>
          </nav>

          <div className="hactions">
            <button className="iconbtn" aria-label="Search products" onClick={() => gate('/shop?focus=search')}><Icon name="search" size={20} /></button>
            <button className="iconbtn" aria-label={`Shopping bag, ${cartCount} items`} onClick={() => gate('/cart')}>
              <Icon name="bag" size={20} />
              <span className="badge-count" hidden={cartCount === 0}>{cartCount}</span>
            </button>
            {isAdminArea && (
              <Link className="btn btn-soft btn-sm admin-pill" href="/admin">Admin</Link>
            )}
            {user ? (
              <div className="account-wrap">
                <button className="account-btn" aria-expanded={accountOpen} onClick={() => setAccountOpen(v => !v)}>
                  <span className="avatar-sm">{user.name.charAt(0).toUpperCase()}</span>
                  <span className="account-name">{user.name.split(' ')[0]}</span>
                  <Icon name="chevron" size={14} />
                </button>
                {accountOpen && (
                  <div className="account-menu">
                    <p className="account-menu-head"><strong>{user.name}</strong><span>{user.email}</span></p>
                    <Link href={user.role === 'admin' ? '/admin' : '/account'}>{user.role === 'admin' ? 'Admin dashboard' : 'My account & orders'}</Link>
                    <a href="/cart" onClick={gateClick('/cart')}>My bag</a>
                    <button type="button" onClick={() => { setAccountOpen(false); logout(); }}><Icon name="logout" size={16} /> Log out</button>
                  </div>
                )}
              </div>
            ) : (
              <Link className="btn btn-dark btn-sm signin-btn" href="/login">Sign in</Link>
            )}
          </div>
        </div>

        {/* Mega menu */}
        {mega && (
          <div className="mega" onMouseLeave={() => setMega(null)}>
            <div className="wrap mega-grid">
              {mega === 'shop' && (
                <>
                  <div>
                    <p className="eyebrow">Categories</p>
                    <div className="mega-links">
                      {categories.length ? categories.map((c: any) => (
                        <a key={c._id} href={`/shop?category=${encodeURIComponent(c.slug)}`} onClick={gateClick(`/shop?category=${encodeURIComponent(c.slug)}`)}>
                          <span className="mega-link-icon"><Icon name="layers" size={17} /></span>
                          <span><strong>{c.name}</strong><small>{c.description || 'Explore essentials'}</small></span>
                          <Icon name="arrow" size={16} className="mega-arrow" />
                        </a>
                      )) : (
                        <a href="/shop" onClick={gateClick('/shop')}><span className="mega-link-icon"><Icon name="grid" size={17} /></span><span><strong>All products</strong></span></a>
                      )}
                    </div>
                  </div>
                  <div className="mega-quick">
                    <p className="eyebrow">Popular right now</p>
                    <a href="/shop?sort=best_selling" onClick={gateClick('/shop?sort=best_selling')}>Bestsellers</a>
                    <a href="/shop?sort=newest" onClick={gateClick('/shop?sort=newest')}>New arrivals</a>
                    <a href="/shop?inStock=true" onClick={gateClick('/shop?inStock=true')}>In stock only</a>
                    <a href="/shop?maxPrice=500" onClick={gateClick('/shop?maxPrice=500')}>Under ₹500</a>
                    <a href="/shop" onClick={gateClick('/shop')} className="textlink" style={{ marginTop: 8 }}>Browse everything →</a>
                  </div>
                  <div className="mega-promo" onClick={() => gate('/shop')} role="button" tabIndex={0}
                    onKeyDown={(e) => { if (e.key === 'Enter') gate('/shop'); }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/images/ref/col-newborn.webp" alt="Newborn essentials" />
                    <div className="mega-promo-body">
                      <span className="badge badge-blush">New season</span>
                      <strong>Soft starts, happy days</strong>
                      <span>Shop the newborn edit →</span>
                    </div>
                  </div>
                </>
              )}
              {mega === 'age' && (
                <>
                  <div style={{ gridColumn: 'span 2' }}>
                    <p className="eyebrow">Find the exact age variant</p>
                    <p className="muted" style={{ marginTop: 8, maxWidth: '48ch', fontSize: '.92rem' }}>
                      Every age has its own price and stock. Pick a stage to see products priced for that exact age.
                    </p>
                    <div className="mega-age-grid">
                      {ages.map((a: string) => (
                        <a key={a} href={`/shop?ageGroup=${encodeURIComponent(a)}`} onClick={gateClick(`/shop?ageGroup=${encodeURIComponent(a)}`)}>
                          <Icon name="sparkle" size={16} /> {a}
                        </a>
                      ))}
                    </div>
                  </div>
                  <div className="mega-promo" onClick={() => gate('/shop')} role="button" tabIndex={0}
                    onKeyDown={(e) => { if (e.key === 'Enter') gate('/shop'); }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/images/ref/stage-2.webp" alt="Toddler collection" />
                    <div className="mega-promo-body">
                      <span className="badge badge-brand">Grow with me</span>
                      <strong>Made for every chapter</strong>
                      <span>0 – 16 years →</span>
                    </div>
                  </div>
                </>
              )}
              {mega === 'collections' && (
                <>
                  <div style={{ gridColumn: 'span 3' }}>
                    <p className="eyebrow">Curated collections</p>
                    <div className="mega-col-grid">
                      {COLLECTION_LINKS.map(c => (
                        <a key={c.label} href={c.href} onClick={gateClick(c.href)}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={c.img} alt={c.label} />
                          <strong>{c.label}</strong>
                          <span>Explore →</span>
                        </a>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Mobile drawer */}
        <div className={`mmenu ${menuOpen ? 'open' : ''}`} id="mmenu">
          <div className="wrap" style={{ paddingTop: 8, paddingBottom: 22 }}>
            <p className="eyebrow" style={{ marginBottom: 12 }}>Explore</p>
            <a href="/shop" onClick={gateClick('/shop')}><Icon name="grid" size={17} /> All Products</a>
            <Link href="/#growing">Our Story</Link>
            {categories.map((c: any) => (
              <a key={c._id} href={`/shop?category=${encodeURIComponent(c.slug)}`} onClick={gateClick(`/shop?category=${encodeURIComponent(c.slug)}`)}>{c.name}</a>
            ))}
            <p className="eyebrow" style={{ margin: '20px 0 10px' }}>Shop by age</p>
            <div className="mmenu-chips">
              {ages.slice(0, 6).map((a: string) => (
                <a key={a} href={`/shop?ageGroup=${encodeURIComponent(a)}`} onClick={gateClick(`/shop?ageGroup=${encodeURIComponent(a)}`)} className="chip">{a}</a>
              ))}
            </div>
            <div className="mmenu-actions">
              {user ? (
                <>
                  <Link className="btn btn-primary" href={user.role === 'admin' ? '/admin' : '/account'}>{user.role === 'admin' ? 'Admin dashboard' : 'My account'}</Link>
                  <button className="btn btn-outline" onClick={() => { setMenuOpen(false); logout(); }}>Log out</button>
                </>
              ) : (
                <>
                  <Link className="btn btn-primary" href="/login">Sign in</Link>
                  <Link className="btn btn-outline" href="/register">Create account</Link>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      <style jsx>{`
        .announcement-bar { background: var(--ink); color: #fff; font-size: .78rem; font-weight: 500; padding: 8px 0; letter-spacing: .01em; }
        .announcement-bar a:hover { color: var(--accent); }
        .site-header { position: sticky; top: 0; z-index: 90; background: rgb(255 255 255 / .96); backdrop-filter: blur(14px); border-bottom: 1px solid var(--line); }
        .hbar { height: var(--header-h); display: flex; align-items: center; gap: 16px; }
        .logo { font-weight: 700; font-size: 1.6rem; letter-spacing: -.055em; color: var(--ink); white-space: nowrap; display: inline-flex; align-items: baseline; }
        .logo span { color: var(--primary); }
        .logo-star { color: var(--blush-300); font-size: .8rem; margin-left: 3px; font-style: normal; }
        .main-nav { display: flex; align-items: center; gap: 4px; margin-left: 20px; }
        .main-nav a, .nav-trigger {
          display: inline-flex; align-items: center; gap: 5px; padding: 10px 14px;
          border-radius: 999px; font-size: .9rem; font-weight: 600; color: var(--ink);
          background: transparent; border: 0; transition: background .2s, color .2s;
        }
        .main-nav a:hover, .nav-trigger:hover, .nav-trigger.open { background: rgb(var(--brand-100)); color: rgb(var(--brand-700)); }
        .hactions { margin-left: auto; display: flex; align-items: center; gap: 6px; }
        .iconbtn { width: 42px; height: 42px; border: 0; background: transparent; border-radius: 50%; display: grid; place-items: center; color: var(--ink); position: relative; transition: background .2s, color .2s; }
        .iconbtn:hover { background: rgb(var(--brand-100)); color: rgb(var(--brand-700)); }
        .badge-count { position: absolute; top: 1px; right: -1px; min-width: 19px; height: 19px; padding: 0 5px; border-radius: 99px; background: var(--primary); color: #fff; font-size: .66rem; font-weight: 700; display: grid; place-items: center; border: 2px solid #fff; }
        .badge-count[hidden] { display: none; }
        .avatar-sm { width: 30px; height: 30px; border-radius: 50%; background: rgb(var(--blush-200)); color: var(--ink); display: grid; place-items: center; font-weight: 700; font-size: .82rem; }
        .account-wrap { position: relative; }
        .account-btn { display: inline-flex; align-items: center; gap: 8px; border: 1px solid var(--line); background: #fff; border-radius: 999px; padding: 5px 12px 5px 5px; min-height: 42px; font-size: .86rem; font-weight: 600; color: var(--ink); }
        .account-btn:hover { border-color: rgb(var(--brand-300)); }
        .account-menu { position: absolute; right: 0; top: calc(100% + 10px); width: 232px; background: #fff; border: 1px solid var(--line); border-radius: 18px; box-shadow: 0 20px 46px rgb(41 35 59 / .16); padding: 8px; z-index: 120; display: flex; flex-direction: column; }
        .account-menu-head { padding: 10px 12px 12px; border-bottom: 1px solid var(--line); margin-bottom: 6px; display: flex; flex-direction: column; }
        .account-menu-head strong { font-size: .9rem; }
        .account-menu-head span { font-size: .75rem; color: var(--ink2); overflow: hidden; text-overflow: ellipsis; }
        .account-menu a, .account-menu button { display: flex; align-items: center; gap: 9px; text-align: left; padding: 10px 12px; border-radius: 11px; font-size: .88rem; font-weight: 500; color: var(--ink); border: 0; background: transparent; min-height: 40px; }
        .account-menu a:hover, .account-menu button:hover { background: rgb(var(--brand-50)); color: rgb(var(--brand-700)); }
        .mega { position: absolute; left: 0; right: 0; top: 100%; background: #fff; border-bottom: 1px solid var(--line); box-shadow: 0 24px 50px rgb(41 35 59 / .1); padding: 26px 0 30px; animation: mega-in .2s ease; }
        @keyframes mega-in { from { opacity: 0; transform: translateY(-6px); } }
        .mega-grid { display: grid; grid-template-columns: 1.35fr .65fr 1fr; gap: 34px; }
        .mega-links { margin-top: 16px; display: grid; gap: 4px; }
        .mega-links a { display: flex; align-items: center; gap: 13px; padding: 10px 12px; border-radius: 14px; transition: background .2s; }
        .mega-links a:hover { background: rgb(var(--brand-50)); }
        .mega-link-icon { width: 36px; height: 36px; border-radius: 11px; background: rgb(var(--brand-100)); color: rgb(var(--brand-700)); display: grid; place-items: center; flex: none; }
        .mega-links strong { display: block; font-size: .9rem; font-weight: 600; }
        .mega-links small { display: block; color: var(--ink2); font-size: .76rem; }
        .mega-arrow { margin-left: auto; color: var(--ink3); }
        .mega-quick { border-left: 1px solid var(--line); padding-left: 26px; margin-top: 16px; display: flex; flex-direction: column; gap: 8px; }
        .mega-quick .eyebrow { margin-bottom: 8px; }
        .mega-quick a { font-size: .9rem; font-weight: 500; color: var(--ink2); padding: 5px 0; }
        .mega-quick a:hover { color: rgb(var(--brand-700)); }
        .mega-promo { border-radius: 20px; overflow: hidden; position: relative; min-height: 232px; cursor: pointer; background: rgb(var(--brand-100)); }
        .mega-promo img { width: 100%; height: 100%; position: absolute; inset: 0; object-fit: cover; transition: transform .6s; }
        .mega-promo:hover img { transform: scale(1.06); }
        .mega-promo::after { content: ""; position: absolute; inset: 0; background: linear-gradient(180deg, transparent 25%, rgb(41 35 59 / .85)); }
        .mega-promo-body { position: absolute; inset: auto 18px 18px; z-index: 1; color: #fff; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
        .mega-promo-body strong { font-size: 1.1rem; font-weight: 700; }
        .mega-promo-body > span:last-child { font-size: .82rem; opacity: .92; }
        .mega-age-grid { margin-top: 18px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
        .mega-age-grid a { display: flex; align-items: center; gap: 8px; padding: 13px 15px; border: 1px solid var(--line); border-radius: 14px; font-size: .88rem; font-weight: 600; color: var(--ink); background: rgb(var(--brand-50) / .5); transition: all .2s; }
        .mega-age-grid a:hover { border-color: var(--primary); background: #fff; color: rgb(var(--brand-700)); }
        .mega-col-grid { margin-top: 16px; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
        .mega-col-grid a { display: flex; flex-direction: column; gap: 4px; }
        .mega-col-grid img { width: 100%; aspect-ratio: 4/3; object-fit: cover; border-radius: 14px; margin-bottom: 6px; transition: transform .4s; }
        .mega-col-grid a:hover img { transform: scale(1.04); }
        .mega-col-grid strong { font-size: .9rem; }
        .mega-col-grid span { font-size: .78rem; color: rgb(var(--brand-700)); font-weight: 600; }
        .burger { display: none; }
        .mmenu { display: none; border-top: 1px solid var(--line); background: #fff; max-height: 78vh; overflow-y: auto; }
        .mmenu a, .mmenu button { display: flex; align-items: center; gap: 10px; padding: 11px 4px; font-size: .95rem; font-weight: 500; border-bottom: 1px solid rgb(var(--line-rgb) / .6); width: 100%; background: transparent; border-inline: 0; border-top: 0; text-align: left; color: var(--ink); }
        .mmenu-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 20px; }
        .mmenu-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 10px; }
        @media (max-width: 1080px) { .main-nav { gap: 0; margin-left: 8px; } .main-nav a, .nav-trigger { padding: 9px 10px; font-size: .86rem; } }
        @media (max-width: 920px) {
          .main-nav { display: none; } .burger { display: grid; } .mega { display: none; }
          .mmenu.open { display: block; } .ann-hide-sm { display: none; }
          .account-name, .admin-pill { display: none; }
        }
        @media (max-width: 480px) {
          .signin-btn { padding: 8px 14px; }
          .logo { font-size: 1.42rem; }
          .hactions { gap: 2px; }
          .iconbtn { width: 38px; height: 38px; }
          .account-btn { padding: 4px 8px 4px 4px; min-height: 38px; gap: 4px; }
        }
      `}</style>
    </>
  );
}
