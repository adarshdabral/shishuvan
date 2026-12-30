'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { readGuestCart, subscribeToGuestCart } from '@/lib/guestCart.mjs';
import { BUSINESS_EMAIL, useSiteContent, whatsappChatUrl } from '@/lib/siteContent';
import { Icon } from './ui';

const AGE_LINKS = ['0–3M', '3–6M', '6–9M', '6–12M', '9–12M', '12–18M', '18–24M', '1–2Y', '2–3Y', '3–5Y'];
const COLLECTION_LINKS = [
  { label: 'Newborn Essentials', href: `/shop?ageGroup=${encodeURIComponent('0–3M')}`, img: '/images/ref/col-newborn.webp' },
  { label: 'Everyday Kidswear', href: '/shop?category=baby-clothing', img: '/images/ref/col-everyday.webp' },
  { label: 'Party Collection', href: '/shop?category=baby-clothing', img: '/images/ref/col-party.png' },
  { label: 'Feeding & Care', href: '/shop?category=feeding-essentials', img: '/images/ref/prod-romper.webp' },
];

export function Header() {
  const { user, loading, logout } = useAuth();
  const { home } = useSiteContent();
  const links = home.siteLinks;
  const logoUrl = links.logoUrl;
  const router = useRouter();
  const pathname = usePathname();
  const [mega, setMega] = useState<'shop' | 'age' | 'collections' | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [cartCount, setCartCount] = useState(0);
  const [categories, setCategories] = useState<any[]>([]);
  const [ages, setAges] = useState<string[]>(AGE_LINKS);
  const [navError, setNavError] = useState(false);
  const [categorySearch, setCategorySearch] = useState('');
  const navRef = useRef<HTMLDivElement>(null);

  const loadNavMeta = () => {
    setNavError(false);
    Promise.all([
      api('/catalog/filters/meta'),
      api('/catalog/categories'),
    ]).then(([m, c]) => {
      if (Array.isArray(m?.ageGroups) && m.ageGroups.length) {
        setAges(m.ageGroups.map((a: any) => a.label));
      }
      setCategories(c.categories || []);
    }).catch(() => setNavError(true));
  };
  useEffect(() => { loadNavMeta(); }, []);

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
      if (!user) {
        try {
          if (alive) setCartCount(readGuestCart().reduce((sum: number, item: any) => sum + item.quantity, 0));
        } catch {
          if (alive) setCartCount(0);
        }
        return;
      }
      if (user.role !== 'customer') { if (alive) setCartCount(0); return; }
      try {
        const res = await api('/cart');
        const n = (res.cart?.items || []).reduce((a: number, i: any) => a + (i.quantity || 0), 0);
        if (alive) setCartCount(n);
      } catch { if (alive) setCartCount(0); }
    }
    loadCart();
    const t = setInterval(loadCart, 15000);
    const unsubscribe = subscribeToGuestCart(loadCart);
    return () => { alive = false; clearInterval(t); unsubscribe(); };
  }, [user, pathname]);

  const gate = (dest: string) => {
    setMega(null); setMenuOpen(false);
    if (loading) return;
    router.push(dest);
  };
  const gateClick = (dest: string) => (e: React.MouseEvent) => { e.preventDefault(); gate(dest); };
  const isAdminArea = pathname.startsWith('/admin');

  return (
    <>
      <div className="announcement-bar">
        <div className="wrap" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          {links.announcement.text && <span>✦ &nbsp;{links.announcement.text}</span>}
          {links.announcement.secondary && <span className="ann-hide-sm">{links.announcement.secondary}</span>}
          <a className="ann-chat" href={whatsappChatUrl(links.whatsappUrl)} target="_blank" rel="noreferrer">
            <Icon name="phone" size={13} /> {links.announcement.chatLabel || 'Chat with us'}
          </a>
        </div>
      </div>

      <header className="site-header" ref={navRef}>
        <div className="hbar wrap">
          <button className="iconbtn burger" aria-label="Open menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(v => !v)}>
            <Icon name={menuOpen ? 'close' : 'menu'} size={22} />
          </button>

          <Link className="logo" href="/" aria-label="ShishuVan home">
            {logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoUrl} alt="" />
            ) : (
              <>Shishu<span>Van</span><i className="logo-star">✦</i></>
            )}
          </Link>

          <nav className="main-nav" aria-label="Primary">
            <Link href="/#growing" aria-current={pathname === '/' ? 'page' : undefined} onMouseEnter={() => setMega(null)}>Our Story</Link>
            <Link href="/shop" aria-current={pathname.startsWith('/shop') ? 'page' : undefined} onMouseEnter={() => setMega(null)}>All Products</Link>
            <button type="button" className={`nav-trigger ${mega === 'shop' ? 'open' : ''}`}
              aria-expanded={mega === 'shop'} aria-haspopup="true"
              onMouseEnter={() => setMega('shop')} onClick={() => setMega(mega === 'shop' ? null : 'shop')}>
              Shop by Category <Icon name="chevron" size={15} className="nav-chevron" />
            </button>
            <button type="button" className={`nav-trigger ${mega === 'age' ? 'open' : ''}`}
              aria-expanded={mega === 'age'} aria-haspopup="true"
              onMouseEnter={() => setMega('age')} onClick={() => setMega(mega === 'age' ? null : 'age')}>
              Shop by Age <Icon name="chevron" size={15} className="nav-chevron" />
            </button>
            <button type="button" className={`nav-trigger ${mega === 'collections' ? 'open' : ''}`}
              aria-expanded={mega === 'collections'} aria-haspopup="true"
              onMouseEnter={() => setMega('collections')} onClick={() => setMega(mega === 'collections' ? null : 'collections')}>
              Collections <Icon name="chevron" size={15} className="nav-chevron" />
            </button>
          </nav>

          <div className="hactions">
            <button className="iconbtn" aria-label="Search products" onClick={() => router.push('/shop?focus=search')}><Icon name="search" size={20} /></button>
            <button className="iconbtn" aria-label={`Shopping bag, ${cartCount} items`} onClick={() => router.push('/cart')}>
              <Icon name="bag" size={20} />
              <span className="badge-count" hidden={cartCount === 0}>{cartCount}</span>
            </button>
            {isAdminArea && (
              <Link className="btn btn-soft btn-sm admin-pill" href="/admin">Admin</Link>
            )}
            {user ? (
              <div className="account-wrap">
                <button type="button" className="account-btn" aria-expanded={accountOpen} aria-haspopup="true"
                  onClick={() => setAccountOpen(v => !v)}>
                  <span className="avatar-sm">{user.name.charAt(0).toUpperCase()}</span>
                  <span className="account-name">{user.name.split(' ')[0]}</span>
                  <Icon name="chevron" size={14} className="nav-chevron" />
                </button>
                {accountOpen && (
                  <div className="account-menu">
                    <p className="account-menu-head"><strong>{user.name}</strong><span>{user.email}</span></p>
                    <Link className="account-menu-action" href={user.role === 'admin' ? '/admin' : '/account'}>
                      <Icon name={user.role === 'admin' ? 'home' : 'user'} size={17} />
                      <span>{user.role === 'admin' ? 'Dashboard' : 'My account & orders'}</span>
                    </Link>
                    <a className="account-menu-action" href="/cart" onClick={gateClick('/cart')}>
                      <Icon name="bag" size={17} /><span>My bag</span>
                    </a>
                    <Link className="account-menu-extra" href="/wishlist">
                      <Icon name="heart" size={17} /><span>Saved items</span>
                    </Link>
                    <Link className="account-menu-extra" href="/account/notifications">
                      <Icon name="bell" size={17} /><span>Notifications</span>
                    </Link>
                    <button type="button" className="account-menu-action" onClick={() => { setAccountOpen(false); logout(); }}>
                      <Icon name="logout" size={17} /><span>Log out</span>
                    </button>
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
                    <p className="eyebrow">Categories {categories.length > 0 && `(${categories.length})`}</p>
                    {categories.length > 6 && (
                      <input className="mega-cat-search" type="search" value={categorySearch}
                        onChange={e => setCategorySearch(e.target.value)} placeholder="Find a category…" aria-label="Find a category" />
                    )}
                    {navError && (
                      <p className="mega-error">Categories couldn’t load. <button type="button" onClick={loadNavMeta}>Retry</button></p>
                    )}
                    <div className="mega-links">
                      {(categories.length
                        ? categories.filter((c: any) => c.name.toLowerCase().includes(categorySearch.trim().toLowerCase()))
                        : []).map((c: any) => (
                        <a key={c._id} href={`/shop?category=${encodeURIComponent(c.slug)}`} onClick={gateClick(`/shop?category=${encodeURIComponent(c.slug)}`)}>
                          <span className={`mega-link-icon ${c.image ? 'has-image' : ''}`}>
                            {c.image ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={c.image} alt="" loading="lazy" />
                            ) : <Icon name="layers" size={17} />}
                          </span>
                          <span><strong>{c.name}</strong><small>{c.description || 'Explore essentials'}</small></span>
                          <Icon name="arrow" size={16} className="mega-arrow" />
                        </a>
                      ))}
                      {!categories.length && !navError && (
                        <a href="/shop" onClick={gateClick('/shop')}><span className="mega-link-icon"><Icon name="grid" size={17} /></span><span><strong>All products</strong></span></a>
                      )}
                      {categories.length > 0 && !categories.some((c: any) => c.name.toLowerCase().includes(categorySearch.trim().toLowerCase())) && (
                        <p className="muted" style={{ fontSize: '.82rem', padding: '8px 12px' }}>No matching category.</p>
                      )}
                    </div>
                    {categories.length > 6 && !categorySearch && (
                      <p className="mega-scroll-hint">Scroll for more categories ↓</p>
                    )}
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
            <Link href="/#growing" aria-current={pathname === '/' ? 'page' : undefined}>Our Story </Link>
            <a href="/shop" aria-current={pathname.startsWith('/shop') ? 'page' : undefined} onClick={gateClick('/shop')}><Icon name="grid" size={17} /> All Products</a>
            {navError && <p className="mega-error">Categories couldn’t load. <button type="button" onClick={loadNavMeta}>Retry</button></p>}
            {categories.map((c: any) => (
              <a key={c._id} className="mmenu-category" href={`/shop?category=${encodeURIComponent(c.slug)}`} onClick={gateClick(`/shop?category=${encodeURIComponent(c.slug)}`)}>
                {c.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.image} alt="" loading="lazy" />
                ) : <Icon name="layers" size={17} />}
                {c.name}
              </a>
            ))}
            <p className="eyebrow" style={{ margin: '20px 0 10px' }}>Shop by age</p>
            <div className="mmenu-chips">
              {ages.map((a: string) => (
                <a key={a} href={`/shop?ageGroup=${encodeURIComponent(a)}`} onClick={gateClick(`/shop?ageGroup=${encodeURIComponent(a)}`)} className="chip">{a}</a>
              ))}
            </div>
            <div className="mmenu-actions">
              {user ? (
                <>
                  <Link className="btn btn-primary" href={user.role === 'admin' ? '/admin' : '/account'}>{user.role === 'admin' ? 'Admin dashboard' : 'My account'}</Link>
                  <button type="button" className="btn btn-outline" onClick={() => { setMenuOpen(false); logout(); }}>Log out</button>
                </>
              ) : (
                <>
                  <Link className="btn btn-primary" href="/login">Sign in</Link>
                  <Link className="btn btn-outline" href="/register">Create account</Link>
                </>
              )}
            </div>
            <div className="mmenu-contact">
              <a className="ann-chat" href={whatsappChatUrl(links.whatsappUrl)} target="_blank" rel="noreferrer">
                <Icon name="phone" size={14} /> {links.announcement.chatLabel || 'Chat with us'}
              </a>
              <a href={`mailto:${BUSINESS_EMAIL}`}><Icon name="mail" size={14} /> {BUSINESS_EMAIL}</a>
            </div>
          </div>
        </div>
      </header>

      <style jsx>{`
        /* Shared navbar tokens — one type scale, rhythm, radius and state model
           across links, dropdown triggers, icons, menus and action buttons. */
        .site-header, .announcement-bar {
          --nav-size: .9rem;
          --nav-weight: 600;
          --nav-line: 1.2;
          --nav-pad-y: 10px;
          --nav-pad-x: 14px;
          --nav-radius: 999px;
          --nav-menu-radius: 14px;
          --nav-control: 42px;
          --nav-gap: 5px;
          --nav-hover-bg: rgb(var(--brand-100));
          --nav-active-bg: rgb(var(--brand-100));
          --nav-hover-fg: rgb(var(--brand-700));
          --nav-muted: var(--ink2);
          --nav-border: var(--line);
          --nav-t: background .2s ease, color .2s ease, border-color .2s ease,
                   transform .2s ease, box-shadow .2s ease;
        }
        .announcement-bar { background: var(--ink); color: #fff; font-size: .78rem; font-weight: 500; padding: 8px 0; letter-spacing: .01em; }
        .ann-chat {
          display: inline-flex; align-items: center; gap: 6px;
          padding: 3px 10px; border-radius: var(--nav-radius);
          font-size: .78rem; font-weight: 600; line-height: 1.4; color: #fff;
          transition: var(--nav-t);
        }
        .ann-chat:hover { background: rgb(255 255 255 / .14); color: var(--accent); }
        .ann-chat:active { transform: scale(.97); }
        .ann-chat:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }

        .site-header { position: sticky; top: 0; z-index: 90; background: rgb(255 255 255 / .96); backdrop-filter: blur(14px); border-bottom: 1px solid var(--line); }
        .site-header :focus-visible { outline: 3px solid var(--primary); outline-offset: 2px; }
        .hbar { height: var(--header-h); display: flex; align-items: center; gap: clamp(8px, 2vw, 16px); }
        .logo { font-weight: 700; font-size: 1.6rem; letter-spacing: -.055em; color: var(--ink); white-space: nowrap; display: inline-flex; align-items: baseline; flex: none; }
        .logo span { color: var(--primary); }
        .logo-star { color: var(--blush-300); font-size: .8rem; margin-left: 3px; font-style: normal; }
        .logo img { display: block; width: auto; max-width: 180px; height: auto; max-height: 42px; object-fit: contain; }

        .hactions { margin-left: auto; display: flex; align-items: center; gap: 6px; flex: none; }
        .iconbtn {
          width: var(--nav-control); height: var(--nav-control);
          border: 1px solid transparent; background: transparent; border-radius: var(--nav-radius);
          display: grid; place-items: center; color: var(--ink); position: relative;
          transition: var(--nav-t);
        }
        .iconbtn:hover { background: var(--nav-hover-bg); color: var(--nav-hover-fg); }
        .iconbtn:active { transform: scale(.94); }
        .badge-count { position: absolute; top: 1px; right: -1px; min-width: 19px; height: 19px; padding: 0 5px; border-radius: 99px; background: var(--primary); color: #fff; font-size: .66rem; font-weight: 700; display: grid; place-items: center; border: 2px solid #fff; }
        .badge-count[hidden] { display: none; }
        .avatar-sm { width: 30px; height: 30px; border-radius: 50%; background: rgb(var(--blush-200)); color: var(--ink); display: grid; place-items: center; font-weight: 700; font-size: .82rem; flex: none; }
        .account-wrap { position: relative; }
        .account-btn {
          display: inline-flex; align-items: center; gap: 8px;
          border: 1px solid var(--nav-border); background: #fff; border-radius: var(--nav-radius);
          padding: 5px 12px 5px 5px; min-height: var(--nav-control);
          font-family: var(--font-sans); font-size: .86rem; font-weight: var(--nav-weight);
          line-height: var(--nav-line); color: var(--ink); transition: var(--nav-t);
        }
        .account-btn:hover, .account-btn[aria-expanded="true"] { border-color: rgb(var(--brand-300)); background: rgb(var(--brand-50)); color: var(--nav-hover-fg); }
        .account-btn:active { transform: scale(.97); }
        .signin-btn, .admin-pill {
          min-height: var(--nav-control); padding: 8px 18px; border-radius: var(--nav-radius);
          font-size: .86rem; font-weight: var(--nav-weight); transition: var(--nav-t);
        }
        .signin-btn:active, .admin-pill:active { transform: scale(.97); }

        /* Dropdowns: one surface, radius, spacing, hover/active/focus treatment. */
        .account-menu, .mega { background: #fff; border: 1px solid var(--line); box-shadow: 0 20px 46px rgb(41 35 59 / .14); }
        .account-menu { position: absolute; right: 0; top: calc(100% + 10px); width: 252px; max-width: calc(100vw - 32px); border-radius: 18px; padding: 8px; z-index: 120; display: flex; flex-direction: column; }
        .account-menu-head { padding: 10px 12px 12px; border-bottom: 1px solid var(--line); margin-bottom: 6px; display: flex; flex-direction: column; }
        .account-menu-head strong { font-size: .9rem; }
        .account-menu-head span { font-size: .75rem; color: var(--nav-muted); overflow: hidden; text-overflow: ellipsis; }
        .account-menu-extra { display: flex; align-items: center; gap: 10px; padding: 9px 12px; border-radius: 10px; font-size: .88rem; font-weight: var(--nav-weight); color: var(--ink); text-decoration: none; }
        .account-menu-extra:hover { background: rgb(var(--brand-50)); color: var(--nav-hover-fg); }
        .mega { position: absolute; left: 0; right: 0; top: 100%; border-inline: 0; border-top: 0; box-shadow: 0 24px 50px rgb(41 35 59 / .1); padding: 26px 0 30px; animation: mega-in .2s ease; }
        @keyframes mega-in { from { opacity: 0; transform: translateY(-6px); } }
        .mega-grid { display: grid; grid-template-columns: 1.35fr .65fr 1fr; gap: 34px; }
        .mega-cat-search { margin-top: 12px; width: 100%; min-height: 38px; padding: 7px 12px; border: 1px solid var(--line); border-radius: 999px; font-family: var(--font-sans); font-size: .82rem; background: #fff; color: var(--ink); }
        .mega-cat-search:focus-visible { outline: 2px solid var(--primary); outline-offset: 1px; }
        .mega-links { margin-top: 12px; display: grid; gap: 4px; max-height: min(56vh, 392px); overflow-y: auto; padding-right: 6px; scrollbar-width: thin; overscroll-behavior: contain; }
        .mega-scroll-hint { margin: 8px 12px 0; font-size: .76rem; font-weight: 600; color: rgb(var(--brand-700)); }
        .mega-error { margin: 10px 12px; font-size: .8rem; color: var(--rose); }
        .mega-error button { background: none; border: 0; color: rgb(var(--brand-700)); font-weight: 700; text-decoration: underline; cursor: pointer; padding: 0 2px; }
        .mega-links a { display: flex; align-items: center; gap: 13px; padding: 10px 12px; border-radius: var(--nav-menu-radius); transition: var(--nav-t); }
        .mega-links a:hover, .mega-links a:active { background: rgb(var(--brand-50)); }
        .mega-link-icon { width: 36px; height: 36px; border-radius: 11px; background: rgb(var(--brand-100)); color: rgb(var(--brand-700)); display: grid; place-items: center; flex: none; }
        .mega-link-icon.has-image { overflow: hidden; }
        .mega-link-icon img { width: 100%; height: 100%; object-fit: cover; }
        .mega-links strong { display: block; font-size: .9rem; font-weight: var(--nav-weight); }
        .mega-links small { display: block; color: var(--nav-muted); font-size: .76rem; }
        .mega-arrow { margin-left: auto; color: var(--ink3); transition: transform .2s ease, color .2s ease; }
        .mega-links a:hover .mega-arrow { transform: translateX(3px); color: var(--nav-hover-fg); }
        .mega-quick { border-left: 1px solid var(--line); padding-left: 26px; margin-top: 16px; display: flex; flex-direction: column; gap: 4px; }
        .mega-quick .eyebrow { margin-bottom: 8px; }
        .mega-quick a { font-size: .9rem; font-weight: 500; color: var(--nav-muted); padding: 8px 10px; border-radius: var(--nav-menu-radius); transition: var(--nav-t); }
        .mega-quick a:hover, .mega-quick a:active { background: rgb(var(--brand-50)); color: var(--nav-hover-fg); }
        .mega-promo { border-radius: 20px; overflow: hidden; position: relative; min-height: 232px; cursor: pointer; background: rgb(var(--brand-100)); }
        .mega-promo:focus-visible { outline: 3px solid var(--primary); outline-offset: 2px; }
        .mega-promo img { width: 100%; height: 100%; position: absolute; inset: 0; object-fit: cover; transition: transform .6s; }
        .mega-promo:hover img { transform: scale(1.06); }
        .mega-promo::after { content: ""; position: absolute; inset: 0; background: linear-gradient(180deg, transparent 25%, rgb(41 35 59 / .85)); }
        .mega-promo-body { position: absolute; inset: auto 18px 18px; z-index: 1; color: #fff; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
        .mega-promo-body strong { font-size: 1.1rem; font-weight: 700; }
        .mega-promo-body > span:last-child { font-size: .82rem; opacity: .92; }
        .mega-age-grid { margin-top: 18px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
        .mega-age-grid a { display: flex; align-items: center; gap: 8px; padding: 13px 15px; border: 1px solid var(--nav-border); border-radius: var(--nav-menu-radius); font-size: .88rem; font-weight: var(--nav-weight); color: var(--ink); background: rgb(var(--brand-50) / .5); transition: var(--nav-t); }
        .mega-age-grid a:hover, .mega-age-grid a:active { border-color: var(--primary); background: #fff; color: var(--nav-hover-fg); }
        .mega-col-grid { margin-top: 16px; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
        .mega-col-grid a { display: flex; flex-direction: column; gap: 4px; padding: 8px; border-radius: var(--nav-menu-radius); transition: var(--nav-t); }
        .mega-col-grid a:hover, .mega-col-grid a:active { background: rgb(var(--brand-50)); }
        .mega-col-grid img { width: 100%; aspect-ratio: 4/3; object-fit: cover; border-radius: 14px; margin-bottom: 6px; transition: transform .4s; }
        .mega-col-grid a:hover img { transform: scale(1.04); }
        .mega-col-grid strong { font-size: .9rem; font-weight: var(--nav-weight); }
        .mega-col-grid span { font-size: .78rem; color: rgb(var(--brand-700)); font-weight: 600; }

        /* Mobile drawer uses the same type, rhythm and states as desktop nav. */
        .burger { display: none; }
        .mmenu { display: none; border-top: 1px solid var(--line); background: #fff; max-height: calc(100dvh - var(--header-h) - 68px); overflow-y: auto; padding-bottom: env(safe-area-inset-bottom); }
        .mmenu a:not(.chip):not(.ann-chat):not(.btn), .mmenu button:not(.btn) {
          display: flex; align-items: center; gap: 10px;
          padding: 12px 14px; min-height: 46px; margin-bottom: 2px;
          border-radius: var(--nav-menu-radius);
          font-family: var(--font-sans); font-size: .95rem; font-weight: var(--nav-weight);
          line-height: var(--nav-line); text-align: left;
          color: var(--ink); background: transparent; border: 1px solid transparent;
          transition: var(--nav-t);
        }
        .mmenu a:not(.chip):not(.ann-chat):not(.btn):hover,
        .mmenu a:not(.chip):not(.ann-chat):not(.btn):active,
        .mmenu button:not(.btn):hover { background: rgb(var(--brand-50)); color: var(--nav-hover-fg); }
        .mmenu a:not(.chip)[aria-current="page"] { color: var(--nav-hover-fg); background: var(--nav-active-bg); border-color: rgb(var(--brand-200)); }
        .mmenu-category img { width: 32px; height: 32px; border-radius: 8px; object-fit: cover; flex: none; }
        .mmenu-category svg { color: rgb(var(--brand-700)); flex: none; }
        .mmenu-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 20px; }
        .mmenu-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 10px; }
        .mmenu-contact { display: flex; flex-direction: column; gap: 4px; margin-top: 18px; padding-top: 16px; border-top: 1px solid var(--line); }
        .mmenu-contact a:not(.ann-chat) {
          display: flex; align-items: center; gap: 10px;
          padding: 10px 14px; border-radius: var(--nav-menu-radius);
          font-size: .88rem; font-weight: 500; color: var(--nav-muted); transition: var(--nav-t);
        }
        .mmenu-contact a:not(.ann-chat):hover { background: rgb(var(--brand-50)); color: var(--nav-hover-fg); }
        .mmenu-contact .ann-chat {
          align-self: flex-start; background: var(--ink); color: #fff;
          font-size: .88rem; padding: 10px 16px;
        }
        .mmenu-contact .ann-chat:hover { background: rgb(var(--brand-800)); color: var(--accent); }
        @media (max-width: 1080px) {
          .site-header { --nav-pad-x: 10px; --nav-size: .86rem; }
        }
        @media (max-width: 920px) {
          .burger { display: grid; } .mega { display: none; }
          .mmenu.open { display: block; } .ann-hide-sm { display: none; }
          .account-name, .admin-pill { display: none; }
        }
        @media (max-width: 560px) {
          .announcement-bar .wrap { justify-content: center; text-align: center; row-gap: 4px; }
        }
        @media (max-width: 480px) {
          .signin-btn { padding: 7px 12px; font-size: .82rem; }
          .logo { font-size: 1.32rem; }
          .hactions { gap: 0; }
          .site-header { --nav-control: 36px; }
          .account-btn { padding: 4px 6px 4px 4px; gap: 4px; }
        }
      `}</style>
    </>
  );
}
