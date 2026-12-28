'use client';
import Link from 'next/link';
import { BUSINESS_EMAIL, useSiteContent, whatsappChatUrl } from '@/lib/siteContent';
import { Icon } from './ui';

export function Footer() {
  const { home } = useSiteContent();
  const links = home.siteLinks;
  return (
    <footer className="site-footer">
      <div className="wrap">
        <div className="footer-top">
          <div className="footer-brand">
            <Link className="logo" href="/" aria-label="ShishuVan home">
              {links.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={links.logoUrl} alt="" />
              ) : <>Shishu<span>Van</span><i className="logo-star">✦</i></>}
            </Link>
            <p>Soft fabrics, joyful prints and age-perfect fits for every little chapter — from first cuddles to big-kid adventures.</p>
            <div className="footer-social">
              <a href={whatsappChatUrl(links.whatsappUrl)} target="_blank" rel="noreferrer" aria-label="Chat with us on WhatsApp"><Icon name="phone" size={18} /></a>
              <a href={`mailto:${BUSINESS_EMAIL}`} aria-label={`Email us at ${BUSINESS_EMAIL}`}><Icon name="mail" size={18} /></a>
              {links.instagramUrl && <a href={links.instagramUrl} target="_blank" rel="noreferrer" aria-label="Instagram"><Icon name="sparkle" size={18} /></a>}
              {links.facebookUrl && <a href={links.facebookUrl} target="_blank" rel="noreferrer" aria-label="Facebook"><Icon name="info" size={18} /></a>}
              <Link href="/account" aria-label="My account"><Icon name="user" size={18} /></Link>
            </div>
          </div>

          <div>
            <h3 className="footer-title">Shop</h3>
            <Link href="/shop">All products</Link>
            <Link href="/shop?category=baby-clothing">Baby Clothing</Link>
            <Link href="/shop?category=baby-skincare">Baby Skincare</Link>
            <Link href="/shop?category=feeding-essentials">Feeding Essentials</Link>
            <Link href="/shop?category=baby-accessories">Accessories</Link>
          </div>

          <div>
            <h3 className="footer-title">By age</h3>
            <Link href="/shop?ageGroup=0-3%20months">0–3 months</Link>
            <Link href="/shop?ageGroup=3-6%20months">3–6 months</Link>
            <Link href="/shop?ageGroup=1-2%20years">1–2 years</Link>
            <Link href="/shop?ageGroup=3-4%20years">3–4 years</Link>
            <Link href="/#growing">All stages</Link>
          </div>

          <div>
            <h3 className="footer-title">Help &amp; care</h3>
            <Link href="/#faqs">FAQs</Link>
            <a href={whatsappChatUrl(links.whatsappUrl)} target="_blank" rel="noreferrer">Chat with us</a>
            <a href={`mailto:${BUSINESS_EMAIL}`}>{BUSINESS_EMAIL}</a>
            <Link href="/account">My account &amp; orders</Link>
            <Link href="/login">Sign in</Link>
          </div>
        </div>

        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} ShishuVan Store. Made with care for little ones.</span>
          <span className="footer-note"><Icon name="shield" size={15} /> Secure checkout &nbsp;·&nbsp; <Icon name="truck" size={15} /> Free shipping above ₹999 &nbsp;·&nbsp; <Icon name="gift" size={15} /> Gift wrap available</span>
        </div>
      </div>

      <style jsx>{`
        .site-footer { background: #fff; border-top: 1px solid var(--line); padding: 56px 0 26px; margin-top: 64px; }
        .footer-top { display: grid; grid-template-columns: 1.5fr repeat(3, 1fr); gap: 40px; padding-bottom: 42px; }
        .footer-brand p { color: var(--ink2); margin-top: 14px; max-width: 34ch; font-size: .92rem; }
        .logo { font-weight: 700; font-size: 1.55rem; letter-spacing: -.055em; display: inline-flex; align-items: baseline; }
        .logo span { color: var(--primary); }
        .logo-star { color: var(--blush-300); font-size: .78rem; margin-left: 3px; font-style: normal; }
        .logo img { display: block; width: auto; max-width: 180px; height: auto; max-height: 42px; object-fit: contain; }
        .footer-social { display: flex; gap: 10px; margin-top: 20px; }
        .footer-social a { width: 40px; height: 40px; border-radius: 12px; background: rgb(var(--brand-50)); color: rgb(var(--brand-700)); display: grid; place-items: center; transition: all .2s; }
        .footer-social a:hover { background: var(--primary); color: #fff; }
        .footer-title { font-size: .78rem; letter-spacing: .14em; text-transform: uppercase; color: var(--ink); font-weight: 700; margin-bottom: 14px; }
        .footer-top > div:not(.footer-brand) { display: flex; flex-direction: column; gap: 9px; }
        .footer-top > div:not(.footer-brand) a { color: var(--ink2); font-size: .9rem; width: fit-content; transition: color .2s; }
        .footer-top > div:not(.footer-brand) a:hover { color: rgb(var(--brand-700)); }
        .footer-bottom { border-top: 1px solid var(--line); padding-top: 20px; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; color: var(--ink2); font-size: .82rem; }
        .footer-note { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 8px; }
        @media (max-width: 900px) { .footer-top { grid-template-columns: repeat(2, 1fr); gap: 32px; } .footer-brand { grid-column: span 2; } }
        @media (max-width: 520px) { .footer-top { grid-template-columns: 1fr 1fr; } .footer-brand { grid-column: span 2; } }
      `}</style>
    </footer>
  );
}
