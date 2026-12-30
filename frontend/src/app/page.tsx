'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api, formatINR } from '@/lib/api';
import { BUSINESS_EMAIL, DEFAULT_HOME_CONTENT, useSiteContent, whatsappChatUrl, type HeadingGroup } from '@/lib/siteContent';
import { Icon, Toast, StarRow } from '@/components/ui';
import { ProductCard } from '@/components/ProductCard';
import { ProductImage } from '@/components/ProductImage';
import { BrandStory, ClosingTransition, HeroVisualLayers, ProductShowcase } from '@/components/home/Scrollytelling';

const FALLBACK_PRODUCTS = [
  { _id: 'f1', name: 'Starlight Muslin Wrap Set', slug: '', shortDescription: 'Newborn · GOTS cotton muslin', displayVariant: { price: 1490 }, images: [{ url: '/images/ref/prod-muslin.webp' }], variants: [{ ageGroupLabel: '0–3M' }, { ageGroupLabel: '3–6M' }], isFeatured: true },
  { _id: 'f2', name: 'Meadow Explorer Romper', slug: '', shortDescription: 'Toddlers · reinforced knees', displayVariant: { price: 1890 }, images: [{ url: '/images/ref/prod-romper.webp' }], variants: [{ ageGroupLabel: '1Y' }, { ageGroupLabel: '2Y' }], isFeatured: true },
  { _id: 'f3', name: 'Garden Party Duo Set', slug: '', shortDescription: 'Big Kids · dress + blazer set', displayVariant: { price: 2990 }, images: [{ url: '/images/ref/prod-duo.webp' }], variants: [{ ageGroupLabel: '7Y' }, { ageGroupLabel: '9Y' }], isFeatured: true },
  { _id: 'f4', name: 'Indigo Street Jacket', slug: '', shortDescription: 'Teens · oversized denim', displayVariant: { price: 3490 }, images: [{ url: '/images/ref/prod-jacket.webp' }], variants: [{ ageGroupLabel: '13Y' }, { ageGroupLabel: '15Y' }], isFeatured: true },
];

const FALLBACK_TESTIMONIALS = [
  { _id: 't1', customerName: 'Ananya Sharma', message: 'The age-wise options made it so easy to find the right fit for my baby. Everything feels incredibly soft.', rating: 5, title: 'Mom of a 2-year-old' },
  { _id: 't2', customerName: 'Rhea Mehta', message: 'Beautiful prints, thoughtful packaging and the gift note was such a lovely touch for my niece’s birthday.', rating: 5, title: 'Aunt of a 6-month-old' },
  { _id: 't3', customerName: 'Priya Nair', message: 'Finally, kidswear that feels special without being scratchy or overdone. We keep coming back.', rating: 5, title: 'Mom of two' },
];

const FALLBACK_FAQS = [
  { _id: 'f1', question: 'How do I choose the right age variant?', answer: 'Use the age filter on the shop page or select the age option on a product page. Each variant shows its own price and availability.' },
  { _id: 'f2', question: 'Are prices different for different age groups?', answer: 'Yes. Each age variant is a separate option with its own price, stock, and availability, so you always see the correct price for the age you choose.' },
  { _id: 'f3', question: 'Do I need an account to shop?', answer: 'No account is needed to browse or add items to your bag. Sign in or create an account at checkout, or to track your orders.' },
];

function safeHref(link: string | undefined, fallback = '/shop') {
  if (!link) return fallback;
  if (link.startsWith('/') && !link.startsWith('//') && !link.includes('..')) return link;
  if (/^#[a-zA-Z0-9_-]+$/.test(link)) return link;
  try {
    const u = new URL(link);
    if (u.protocol === 'https:') return u.toString();
  } catch {}
  return fallback;
}

function safeImage(url: string | undefined) {
  if (!url) return '';
  if (url.startsWith('/') && !url.startsWith('//') && !url.includes('..')) return url;
  try {
    const u = new URL(url);
    if (u.protocol === 'https:') return u.toString();
  } catch {}
  return '';
}

function Heading({ group }: { group: HeadingGroup }) {
  return (
    <>
      {group.eyebrow && <p className="eyebrow">{group.eyebrow}</p>}
      <h2>
        {group.headingBefore}{' '}
        {group.headingAccent && <span className="editorial" style={{ color: 'rgb(var(--brand-700))' }}>{group.headingAccent}</span>}
        {group.headingAfter && <> {group.headingAfter}</>}
      </h2>
    </>
  );
}

export default function HomePage() {
  const { home, carousel, featured, testimonials: cmsTestimonials, faqs: cmsFaqs } = useSiteContent();
  const router = useRouter();
  const [stage, setStage] = useState(0);
  const [products, setProducts] = useState<any[]>([]);
  const [catalogCategories, setCatalogCategories] = useState<any[]>([]);
  const [toast, setToast] = useState('');
  const highlightsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api('/catalog/products?limit=8').then(r => setProducts(r.products || [])).catch(() => {});
    api('/catalog/categories').then(r => setCatalogCategories(r.categories || [])).catch(() => {});
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  const gate = (dest: string) => {
    router.push(safeHref(dest));
  };
  const gateLink = (dest: string) => (e: React.MouseEvent) => {
    if (dest.startsWith('#')) return;
    e.preventDefault();
    gate(dest);
  };

  const testimonials = cmsTestimonials.length ? cmsTestimonials : FALLBACK_TESTIMONIALS;
  const faqs = cmsFaqs.length ? cmsFaqs : FALLBACK_FAQS;
  const featuredList = featured.length
    ? featured.map(f => f.product || f)
    : (products.length ? products.slice(0, 4) : FALLBACK_PRODUCTS);
  const stages = home.stages.items.length ? home.stages.items : DEFAULT_HOME_CONTENT.stages.items;
  const baseCategories = home.categories.items.length ? home.categories.items : DEFAULT_HOME_CONTENT.categories.items;
  // Homepage tiles follow the admin-controlled global category display order and hide inactive categories.
  const categories = catalogCategories.length
    ? baseCategories
        .filter((c: any) => catalogCategories.some((cc: any) => cc.slug === c.slug))
        .slice()
        .sort((a: any, b: any) => {
          const ia = catalogCategories.findIndex((cc: any) => cc.slug === a.slug);
          const ib = catalogCategories.findIndex((cc: any) => cc.slug === b.slug);
          return (ia < 0 ? Number.MAX_SAFE_INTEGER : ia) - (ib < 0 ? Number.MAX_SAFE_INTEGER : ib);
        })
    : baseCategories;
  const values = home.values.items.length ? home.values.items : DEFAULT_HOME_CONTENT.values.items;
  const currentStage = stages[Math.min(stage, stages.length - 1)];
  const words = home.marquee.length ? home.marquee : DEFAULT_HOME_CONTENT.marquee;
  const whatsapp = whatsappChatUrl(home.siteLinks.whatsappUrl);
  const scrollHighlights = (dir: number) => highlightsRef.current?.scrollBy({ left: dir * 340, behavior: 'smooth' });
  const hero = home.hero;
  const stickerLines = hero.stickerText.split('\n');

  return (
    <div className="home">
      {/* HERO */}
      <section className="hero" id="hero">
        <div className="wrap hero-grid">
          <div className="hero-copy">
            {hero.pill && <span className="hero-pill hero-enter"><Icon name="sparkle" size={15} /> {hero.pill}</span>}
            <h1 className="hero-enter hero-enter-d1">{hero.titleBefore}<br /><em>{hero.titleAccent}</em></h1>
            <p className="hero-sub hero-enter hero-enter-d2">{hero.subtitle}</p>
            <div className="hero-actions hero-enter hero-enter-d3">
              {hero.primaryCta.label && (
                <a href={safeHref(hero.primaryCta.link)} onClick={gateLink(safeHref(hero.primaryCta.link))} className="btn btn-primary btn-lg">
                  {hero.primaryCta.label} <Icon name="arrow" size={18} />
                </a>
              )}
              {hero.secondaryCta.label && (
                <a href={safeHref(hero.secondaryCta.link, '#growing')} className="btn btn-outline btn-lg">
                  {hero.secondaryCta.label} <Icon name="chevron" size={17} />
                </a>
              )}
            </div>
            <div className="hero-trust hero-enter hero-enter-d4">
              {hero.trust.map((t, i) => (
                <div key={i} style={{ display: 'flex', flexDirection: 'column' }}>
                  <strong>{t.value}</strong><span>{t.label}</span>
                </div>
              ))}
            </div>
          </div>

          <HeroVisualLayers />
        </div>
      </section>

      <div className="marquee" aria-hidden="true">
        <div className="marquee-track">
          {[...words, ...words].map((w, i) => <span key={i}>✦ &nbsp;{w}</span>)}
        </div>
      </div>

      {/* GROWING UP — interactive age selector */}
      <section className="section-block" id="growing" style={{ background: currentStage.tint, transition: 'background .5s ease' }}>
        <div className="wrap">
          <div className="section-head reveal">
            <div><Heading group={home.stages} />{home.stages.description && <p>{home.stages.description}</p>}</div>
            {home.stages.ctaLabel && (
              <a href={safeHref(home.stages.ctaLink)} onClick={gateLink(safeHref(home.stages.ctaLink))} className="btn btn-outline btn-sm">
                {home.stages.ctaLabel} <Icon name="arrow" size={15} />
              </a>
            )}
          </div>

          <div className="stages-tabs reveal" role="tablist" aria-label="Choose an age stage">
            {stages.map((s, i) => (
              <button key={s.name} role="tab" aria-selected={stage === i} className={`stage-tab ${stage === i ? 'active' : ''}`} onClick={() => setStage(i)}>
                <strong>{s.name}</strong><span>{s.range}</span>
              </button>
            ))}
          </div>

          <div className="stage-showcase reveal">
            <div className="stage-visual">
              {stages.map((s, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={i} src={safeImage(s.img)} alt={`${s.name} clothing edit`} className={stage === i ? 'on' : ''} loading="lazy" />
              ))}
              <span className="stage-visual-tag"><Icon name="sparkle" size={15} /> {currentStage.name} · {currentStage.range}</span>
            </div>
            <div className="stage-detail">
              <span className="badge badge-brand">Sizes {currentStage.sizes}</span>
              <p className="stage-quote editorial">“{currentStage.quote}”</p>
              <h3>{currentStage.name} edits</h3>
              <p className="muted">{currentStage.text}</p>
              <a href={`/shop?ageGroup=${encodeURIComponent(currentStage.ageParam)}`}
                onClick={gateLink(`/shop?ageGroup=${encodeURIComponent(currentStage.ageParam)}`)}
                className="btn btn-dark">Shop {currentStage.name} <Icon name="arrow" size={17} /></a>
            </div>
          </div>
        </div>
      </section>

      {/* CATEGORIES — bento */}
      <section className="section-block">
        <div className="wrap">
          <div className="section-head reveal">
            <div><Heading group={home.categories} /></div>
            {home.categories.ctaLabel && (
              <a href={safeHref(home.categories.ctaLink)} onClick={gateLink(safeHref(home.categories.ctaLink))} className="textlink">
                {home.categories.ctaLabel}
              </a>
            )}
          </div>
          <div className="bento-grid reveal stagger">
            {categories.map((c, i) => {
              const dest = `/shop?category=${encodeURIComponent(c.slug)}`;
              const catalogImage = catalogCategories.find(category => category.slug === c.slug)?.image;
              return (
                <a key={c.name} href={dest} onClick={gateLink(dest)} className={`bento-tile ${c.size} ${c.tone}`}>
                  <div className="bento-copy">
                    <span className="badge" style={{ background: 'rgba(255,255,255,.75)', color: 'var(--ink)' }}>0{i + 1}</span>
                    <h3>{c.name}</h3>
                    <p>{c.desc}</p>
                    <span className="bento-cta">Explore <Icon name="arrow" size={16} /></span>
                  </div>
                  <ProductImage src={safeImage(catalogImage || c.img) || '/images/ref/col-newborn.webp'} alt={c.name} loading="lazy" />
                </a>
              );
            })}
          </div>
        </div>
      </section>

      {/* SEASONAL HIGHLIGHTS — from CMS carousel */}
      {carousel.length > 0 && (
        <section className="section-block highlights-section" aria-label="Seasonal highlights">
          <div className="wrap">
            <div className="section-head reveal">
              <div><Heading group={home.highlights} /></div>
              <div className="highlights-nav">
                <button type="button" aria-label="Previous highlight" onClick={() => scrollHighlights(-1)}><Icon name="chevron" size={18} /></button>
                <button type="button" aria-label="Next highlight" onClick={() => scrollHighlights(1)}><Icon name="chevron" size={18} /></button>
              </div>
            </div>
            <div className="highlights-scroll reveal" ref={highlightsRef}>
              {carousel.map((c: any) => {
                const dest = safeHref(c.ctaLink);
                return (
                  <article key={c._id} className="highlight-card card">
                    <ProductImage src={safeImage(c.imageUrl)} alt={c.title || 'Seasonal highlight'} loading="lazy" />
                    <div className="highlight-copy">
                      {c.title && <h3>{c.title}</h3>}
                      {c.subtitle && <p className="muted">{c.subtitle}</p>}
                      {c.ctaText && (
                        <a href={dest} onClick={gateLink(dest)} className="textlink">
                          {c.ctaText} <Icon name="arrow" size={15} />
                        </a>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* PRODUCT SHOWCASE — scroll-driven editorial composition */}
      <ProductShowcase gate={gate} />

      {/* FEATURED PRODUCTS — CMS featuredProducts with catalog fallback */}
      <section className="section-block" style={{ background: '#fff' }}>
        <div className="wrap">
          <div className="section-head reveal">
            <div>
              <Heading group={home.featured} />
              {home.featured.description && <p>{home.featured.description}</p>}
            </div>
            {home.featured.ctaLabel && (
              <a href={safeHref(home.featured.ctaLink)} onClick={gateLink(safeHref(home.featured.ctaLink))} className="btn btn-outline btn-sm">
                {home.featured.ctaLabel} <Icon name="arrow" size={15} />
              </a>
            )}
          </div>
          <div className="home-product-grid reveal stagger">
            {featuredList.map((p: any, i: number) => (
              p.slug
                ? <ProductCard key={p._id || i} product={p} onNotify={setToast} badge={i === 0 ? 'Bestseller' : undefined} />
                : <div key={p._id || i} className="featured-fallback card" onClick={() => gate('/shop')} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') gate('/shop'); }}>
                    <div className="ff-img">
                      <ProductImage src={safeImage(p.images?.[0]?.url)} alt={p.name} />
                    </div>
                    <div className="ff-body">
                      <span className="badge badge-brand">Featured</span>
                      <h3>{p.name}</h3>
                      <p className="muted">{p.shortDescription}</p>
                      <div className="ff-bottom"><strong>{formatINR(p.displayVariant?.price || 0)}</strong><span className="btn btn-primary btn-sm">Shop now <Icon name="arrow" size={15} /></span></div>
                    </div>
                  </div>
            ))}
          </div>
        </div>
      </section>

      {/* BRAND STORY — sticky, scroll-driven narrative */}
      <BrandStory gate={gate} />

      {/* VALUES */}
      <section className="section-block" id="craft">
        <div className="wrap">
          <div className="section-head reveal"><div><Heading group={home.values} /></div></div>
          <div className="values-grid reveal stagger">
            {values.map((v, i) => (
              <div key={`${v.title}-${i}`} className="value-card card">
                <div className="value-icon"><Icon name={v.icon} size={24} /></div>
                <h3>{v.title}</h3>
                <p className="muted">{v.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* TESTIMONIALS */}
      <section className="section-block" style={{ background: '#fff' }}>
        <div className="wrap">
          <div className="section-head reveal"><div><Heading group={home.testimonials} /></div></div>
          <div className="quotes-grid reveal">
            {testimonials.slice(0, 4).map((t: any) => (
              <article key={t._id} className="quote-card card">
                <StarRow rating={t.rating || 5} />
                <p className="quote-text">“{t.message}”</p>
                <div className="quote-author">
                  <span className="avatar-sm">{t.customerName?.charAt(0) || 'P'}</span>
                  <div><strong>{t.customerName}</strong>{t.title && <small>{t.title}</small>}</div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* FAQS */}
      <section className="section-block" id="faqs">
        <div className="wrap faq-layout reveal">
          <div>
            <Heading group={home.faqs} />
            {home.faqs.description && <p className="muted" style={{ marginTop: 14, maxWidth: '36ch' }}>{home.faqs.description}</p>}
            <div className="faq-contact">
              {home.faqs.ctaLabel && (
                <a className="btn btn-outline btn-sm" href={whatsapp} target="_blank" rel="noreferrer">
                  <Icon name="phone" size={16} /> {home.faqs.ctaLabel}
                </a>
              )}
              <a className="textlink" href={`mailto:${BUSINESS_EMAIL}`}><Icon name="mail" size={15} /> {BUSINESS_EMAIL}</a>
            </div>
          </div>
          <div className="faq-list">
            {faqs.map((f: any) => (
              <details key={f._id} className="faq-item card">
                <summary><span>{f.question}</span><Icon name="plus" size={18} /></summary>
                <p className="muted">{f.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* CLOSING — scroll-driven visual transition into the final CTA */}
      <ClosingTransition gate={gate} />

      {/* NEWSLETTER */}
      <section className="newsletter">
        <div className="wrap newsletter-inner reveal">
          <div>
            <p className="eyebrow plain" style={{ color: 'rgb(var(--brand-700))' }}>{home.newsletter.eyebrow}</p>
            <h2>{home.newsletter.headingBefore}<span className="editorial">{home.newsletter.headingAccent}</span>{home.newsletter.headingAfter}</h2>
            <p className="muted">{home.newsletter.description}</p>
          </div>
          <form onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const email = (form.elements.namedItem('email') as HTMLInputElement).value;
            const consent = (form.elements.namedItem('consent') as HTMLInputElement).checked;
            try {
              const res = await api('/catalog/newsletter/subscribe', { method: 'POST', json: { email, consent } });
              setToast(res.message || home.newsletter.successMessage);
              form.reset();
            } catch (err: any) { setToast(err.message || 'Could not subscribe right now'); }
          }}>
            <input type="email" name="email" className="input" required placeholder="Parent’s email address" aria-label="Email address" />
            <label className="admin-check" style={{ width: '100%', fontSize: '.82rem' }}>
              <input type="checkbox" name="consent" required /> I agree to receive ShishuVan updates by email.
            </label>
            <button className="btn btn-primary" type="submit">{home.newsletter.ctaLabel} <Icon name="arrow" size={17} /></button>
          </form>
        </div>
      </section>

      <Toast message={toast} />

      <style jsx>{`
        .hero { background: var(--bg); padding: 58px 0 66px; position: relative; overflow: hidden; }
        .hero-grid { display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, .95fr); gap: clamp(28px, 4vw, 56px); align-items: center; }
        .hero-pill { display: inline-flex; align-items: center; gap: 8px; padding: 8px 16px; border-radius: 99px; background: #fff; border: 1px solid rgb(var(--brand-200)); color: rgb(var(--brand-700)); font-size: .78rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; box-shadow: 0 6px 20px rgb(139 92 246 / .08); }
        .hero h1 { font-size: clamp(2.7rem, 6.4vw, 5.8rem); line-height: .98; letter-spacing: -.055em; margin-top: 22px; }
        .hero h1 em { font-family: var(--font-serif); font-style: italic; font-weight: 500; color: var(--primary); letter-spacing: -.02em; }
        .hero-sub { color: var(--ink2); font-size: clamp(.96rem, 1.4vw, 1.08rem); line-height: 1.65; max-width: 46ch; margin-top: 22px; }
        .hero-actions { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 30px; }
        .hero-trust { display: flex; align-items: center; gap: 22px; margin-top: 42px; flex-wrap: wrap; }
        .hero-trust strong { font-size: 1.05rem; font-weight: 700; }
        .hero-trust span { font-size: .78rem; color: var(--ink2); }
        .section-block { padding: clamp(48px, 6vw, 78px) 0; }
        .stages-tabs { display: flex; gap: 10px; overflow-x: auto; padding-bottom: 8px; margin-bottom: 24px; scrollbar-width: thin; }
        .stage-tab { flex: 1 0 auto; min-width: 140px; text-align: left; background: rgb(255 255 255 / .72); border: 1px solid var(--line); border-radius: 18px; padding: 14px 18px; min-height: 70px; display: flex; flex-direction: column; gap: 2px; transition: all .25s; }
        .stage-tab strong { font-size: .98rem; font-weight: 700; color: var(--ink); }
        .stage-tab span { font-size: .78rem; color: var(--ink2); }
        .stage-tab:hover { border-color: rgb(var(--brand-300)); }
        .stage-tab.active { background: var(--ink); border-color: var(--ink); color: #fff; box-shadow: 0 12px 26px rgb(41 35 59 / .18); }
        .stage-tab.active strong { color: #fff; } .stage-tab.active span { color: rgb(var(--brand-200)); }
        .stage-showcase { display: grid; grid-template-columns: minmax(0, .85fr) minmax(0, 1.15fr); gap: clamp(24px, 4vw, 42px); align-items: center; }
        .stage-visual { border-radius: 30px; overflow: hidden; aspect-ratio: 4 / 4.4; position: relative; background: #fff; box-shadow: 0 22px 50px rgb(41 35 59 / .13); }
        .stage-visual img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0; transition: opacity .5s ease; }
        .stage-visual img.on { opacity: 1; }
        .stage-visual-tag { position: absolute; left: 16px; bottom: 16px; display: inline-flex; align-items: center; gap: 7px; padding: 9px 15px; border-radius: 99px; background: rgb(255 255 255 / .94); font-size: .8rem; font-weight: 700; color: var(--ink); }
        .stage-detail { padding: 8px 0; }
        .stage-quote { font-size: clamp(1.8rem, 3.4vw, 2.7rem); line-height: 1.15; margin: 18px 0 10px; color: rgb(var(--brand-700)); }
        .stage-detail h3 { font-size: clamp(1.6rem, 2.8vw, 2.2rem); margin-bottom: 12px; }
        .stage-detail p.muted { max-width: 48ch; line-height: 1.7; }
        .stage-detail .btn { margin-top: 24px; }
        .bento-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); grid-auto-rows: 230px; gap: 18px; }
        .bento-tile { position: relative; border-radius: 26px; overflow: hidden; padding: 24px; display: flex; align-items: flex-end; transition: transform .3s, box-shadow .3s; }
        .bento-tile:hover { transform: translateY(-4px); box-shadow: 0 20px 40px rgb(76 29 149 / .14); }
        .bento-tile.big { grid-row: span 2; }
        .bento-tile.wide { grid-column: span 2; }
        .bento-tile.lilac { background: rgb(var(--brand-100)); }
        .bento-tile.blush { background: rgb(var(--blush-100)); }
        .bento-tile.milk { background: #F3F0FA; }
        .bento-copy { position: relative; z-index: 2; display: flex; flex-direction: column; align-items: flex-start; gap: 7px; max-width: 20ch; }
        .bento-copy h3 { font-size: 1.5rem; }
        .bento-copy p { font-size: .86rem; color: var(--ink2); }
        .bento-cta { margin-top: 6px; display: inline-flex; align-items: center; gap: 7px; font-weight: 700; font-size: .84rem; color: rgb(var(--brand-700)); }
        .bento-tile img { position: absolute; right: 0; bottom: 0; width: 60%; height: 72%; object-fit: cover; object-position: top center; border-radius: 20px 0 0 0; transition: transform .5s; box-shadow: 0 12px 30px rgb(41 35 59 / .12); }
        .bento-tile.big img { width: 74%; height: 58%; border-radius: 22px; right: 16px; top: 18px; bottom: auto; }
        .bento-tile.wide img { width: 46%; height: 88%; }
        .bento-tile:hover img { transform: scale(1.05); }
        .highlights-section { background: #fff; }
        .highlights-nav { display: flex; gap: 8px; }
        .highlights-nav button { width: 38px; height: 38px; border-radius: 50%; border: 1px solid var(--line); background: #fff; color: var(--ink); display: grid; place-items: center; cursor: pointer; }
        .highlights-nav button:first-child svg { transform: rotate(180deg); }
        .highlights-nav button:hover { border-color: rgb(var(--brand-400)); color: rgb(var(--brand-700)); }
        .highlights-scroll { display: flex; gap: 18px; overflow-x: auto; padding-bottom: 10px; scrollbar-width: thin; }
        .highlight-card { flex: 0 0 min(340px, 84vw); overflow: hidden; padding: 0; display: flex; flex-direction: column; }
        .highlight-card img { width: 100%; aspect-ratio: 16 / 10; object-fit: cover; display: block; }
        .highlight-copy { padding: 18px 20px 22px; display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
        .highlight-copy h3 { font-size: 1.22rem; }
        .highlight-copy p { font-size: .9rem; line-height: 1.55; }
        .home-product-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 18px; }
        .featured-fallback { overflow: hidden; cursor: pointer; display: flex; flex-direction: column; }
        .ff-img { aspect-ratio: 4 / 4.2; overflow: hidden; background: rgb(var(--brand-50)); }
        .ff-img img { width: 100%; height: 100%; object-fit: cover; transition: transform .5s; }
        .featured-fallback:hover .ff-img img { transform: scale(1.06); }
        .ff-body { padding: 16px 18px 18px; display: flex; flex-direction: column; gap: 8px; flex: 1; }
        .ff-body h3 { font-size: 1.05rem; }
        .ff-body p { font-size: .82rem; }
        .ff-bottom { margin-top: auto; padding-top: 10px; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
        .ff-bottom strong { font-size: 1.15rem; }
        .values-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; }
        .value-card { padding: 28px; }
        .value-icon { width: 52px; height: 52px; border-radius: 16px; background: rgb(var(--brand-100)); color: rgb(var(--brand-700)); display: grid; place-items: center; margin-bottom: 18px; }
        .value-card h3 { font-size: 1.3rem; margin-bottom: 10px; }
        .value-card p { font-size: .92rem; line-height: 1.65; }
        .quotes-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 18px; }
        .quote-card { padding: 24px; display: flex; flex-direction: column; gap: 14px; }
        .quote-text { font-size: .96rem; color: var(--ink); line-height: 1.6; flex: 1; }
        .quote-author { display: flex; align-items: center; gap: 11px; padding-top: 12px; border-top: 1px solid var(--line); }
        .avatar-sm { width: 38px; height: 38px; border-radius: 50%; background: rgb(var(--blush-100)); color: rgb(var(--blush-600)); display: grid; place-items: center; font-weight: 700; }
        .quote-author strong { display: block; font-size: .88rem; }
        .quote-author small { color: var(--ink2); font-size: .76rem; }
        .faq-contact { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; margin-top: 20px; }
        .faq-contact .textlink { display: inline-flex; align-items: center; gap: 7px; font-size: .88rem; }
        .faq-layout { display: grid; grid-template-columns: minmax(0, .8fr) minmax(0, 1.2fr); gap: clamp(28px, 4vw, 56px); align-items: start; }
        .faq-layout h2 { font-size: clamp(1.9rem, 3.4vw, 2.7rem); margin-top: 12px; }
        .faq-list { display: grid; gap: 12px; }
        .faq-item { padding: 0 20px; }
        .faq-item summary { list-style: none; cursor: pointer; display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 18px 0; font-weight: 600; font-size: .98rem; }
        .faq-item summary::-webkit-details-marker { display: none; }
        .faq-item summary svg { color: rgb(var(--brand-700)); transition: transform .25s; flex: none; }
        .faq-item[open] summary svg { transform: rotate(45deg); }
        .faq-item p { padding-bottom: 18px; font-size: .92rem; line-height: 1.7; }
        .newsletter { background: rgb(var(--blush-100)); padding: 58px 0; margin-top: 20px; }
        .newsletter-inner { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: clamp(24px, 4vw, 40px); align-items: center; }
        .newsletter h2 { font-size: clamp(1.8rem, 3.2vw, 2.5rem); margin: 12px 0 10px; max-width: 24ch; }
        .newsletter form { display: flex; gap: 10px; flex-wrap: wrap; }
        .newsletter input { flex: 1; min-width: 180px; }
        @media (max-width: 1080px) { .home-product-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .bento-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .bento-tile.wide { grid-column: span 2; } }
        @media (max-width: 860px) {
          .hero-grid, .stage-showcase, .faq-layout, .newsletter-inner { grid-template-columns: 1fr; }
          .hero { padding: 36px 0 48px; }
          .hero h1 { font-size: clamp(2.6rem, 7.2vw, 4.2rem); }
          .values-grid { grid-template-columns: 1fr; }
          .section-block { padding: 52px 0; }
        }
        @media (max-width: 560px) {
          .home-product-grid { grid-template-columns: 1fr; }
          .bento-grid { grid-template-columns: 1fr; grid-auto-rows: 210px; }
          .bento-tile.big, .bento-tile.wide { grid-column: span 1; grid-row: span 1; }
          .bento-tile { padding: 18px; }
          .bento-tile img { width: 46%; }
          .hero h1 { font-size: clamp(2.35rem, 10.5vw, 3.2rem); }
          .hero-actions .btn { flex: 1 1 160px; }
          .hero-trust { gap: 14px; margin-top: 28px; }
          .ff-bottom { flex-wrap: wrap; }
          .newsletter input { min-width: 0; width: 100%; }
          .newsletter form .btn { width: 100%; }
        }
      `}</style>
    </div>
  );
}
