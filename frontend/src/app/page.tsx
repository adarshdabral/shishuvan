'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { api, formatINR } from '@/lib/api';
import { Icon, Toast, StarRow } from '@/components/ui';
import { ProductCard } from '@/components/ProductCard';

const STAGES = [
  { name: 'Newborn', range: '0–3 months', sizes: '0–3M', ageParam: '0-3 months', quote: 'From the first cuddle…', text: 'Cloud-soft muslin, wrap closures that never disturb sleep, and not a single scratchy seam. Welcome home, little one.', img: '/images/ref/stage-0.webp', tint: '#FFF0F4' },
  { name: 'Infants', range: '3–12 months', sizes: '3–12M', ageParam: '3-6 months', quote: 'To the first roll, reach & giggle…', text: 'Two-way zips for 3 a.m. changes, fold-over mittens and prints drawn to be stared at during tummy time.', img: '/images/ref/stage-1.webp', tint: '#F1EAFF' },
  { name: 'Toddlers', range: '1–3 years', sizes: '1–3Y', ageParam: '1-2 years', quote: 'To the first little adventure…', text: 'Reinforced knees, grippy details and rompers built for puddles, parks and very serious expeditions to the garden gate.', img: '/images/ref/stage-2.webp', tint: '#E9F6EF' },
  { name: 'Little Kids', range: '4–6 years', sizes: '4–6Y', ageParam: '3-4 years', quote: 'To twirls, tales & dress-up days…', text: 'Party dresses that survive the playground, capes on Tuesdays, and pockets — always, properly, pockets.', img: '/images/ref/stage-3.png', tint: '#FFF5E6' },
  { name: 'Big Kids', range: '7–12 years', sizes: '7–12Y', ageParam: '6-12 months', quote: 'To discovering their own style…', text: 'They choose now. We just make sure the quality, comfort and confidence keep up with their opinions.', img: '/images/ref/stage-4.webp', tint: '#EAF2FF' },
  { name: 'Teens', range: '13–16 years', sizes: '13–16Y', ageParam: '3-4 years', quote: 'Every age. Every moment. Every expression.', text: 'Streetwear silhouettes, editorial cuts and zero “kids’ department” energy. Fashion that takes them seriously.', img: '/images/ref/stage-5.webp', tint: '#F3E8FF' },
];

const CATEGORY_TILES = [
  { name: 'Baby Clothing', slug: 'baby-clothing', desc: 'Soft layers for every wiggle', img: '/images/ref/col-newborn.webp', tone: 'lilac', size: 'big' },
  { name: 'Baby Skincare', slug: 'baby-skincare', desc: 'Gentle everyday care', img: '/images/ref/prod-muslin.webp', tone: 'blush', size: 'small' },
  { name: 'Feeding Essentials', slug: 'feeding-essentials', desc: 'Happy mealtimes, less mess', img: '/images/ref/prod-romper.webp', tone: 'milk', size: 'small' },
  { name: 'Baby Accessories', slug: 'baby-accessories', desc: 'The little finishing touches', img: '/images/ref/col-everyday.webp', tone: 'lilac', size: 'wide' },
];

const SCENES = [
  { eyebrow: 'The Bloom Edit · SS ’26', title: 'A garden you can wear.', text: 'Oversized paper blooms, hand-ruffled tulle and dresses made to twirl in. Every piece begins as an illustration in our atelier.', img: '/images/ref/camp-0.png' },
  { eyebrow: 'Twilight Stories', title: 'Drama they can actually play in.', text: 'Deep indigo tulle layered over soft cotton lining. No scratchy seams, no glitter that sheds — just magic that survives the playground.', img: '/images/ref/camp-1.png' },
  { eyebrow: 'Made to be handed down', title: 'For this chapter & the next.', text: 'Reinforced knees, adjustable waists and fabrics that soften with every wash. Thoughtfully made for little ones and the next child too.', img: '/images/ref/camp-2.webp' },
];

const FALLBACK_PRODUCTS = [
  { _id: 'f1', name: 'Starlight Muslin Wrap Set', slug: '', shortDescription: 'Newborn · GOTS cotton muslin', displayVariant: { price: 1490 }, images: [{ url: '/images/ref/prod-muslin.webp' }], variants: [{ ageGroupLabel: '0–3M' }, { ageGroupLabel: '3–6M' }], isFeatured: true },
  { _id: 'f2', name: 'Meadow Explorer Romper', slug: '', shortDescription: 'Toddlers · reinforced knees', displayVariant: { price: 1890 }, images: [{ url: '/images/ref/prod-romper.webp' }], variants: [{ ageGroupLabel: '1Y' }, { ageGroupLabel: '2Y' }], isFeatured: true },
  { _id: 'f3', name: 'Garden Party Duo Set', slug: '', shortDescription: 'Big Kids · dress + blazer set', displayVariant: { price: 2990 }, images: [{ url: '/images/ref/prod-duo.webp' }], variants: [{ ageGroupLabel: '7Y' }, { ageGroupLabel: '9Y' }], isFeatured: true },
  { _id: 'f4', name: 'Indigo Street Jacket', slug: '', shortDescription: 'Teens · oversized denim', displayVariant: { price: 3490 }, images: [{ url: '/images/ref/prod-jacket.webp' }], variants: [{ ageGroupLabel: '13Y' }, { ageGroupLabel: '15Y' }], isFeatured: true },
];

export default function HomePage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [stage, setStage] = useState(0);
  const [scene, setScene] = useState(0);
  const [landing, setLanding] = useState<any>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [toast, setToast] = useState('');

  useEffect(() => {
    api('/catalog/landing').then(setLanding).catch(() => {});
    api('/catalog/products?limit=8').then(r => setProducts(r.products || [])).catch(() => {});
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  // Subtle hero parallax (homepage only, respects reduced motion / touch devices)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!window.matchMedia('(pointer: fine)').matches) return;
    const hero = document.getElementById('hero') as HTMLElement | null;
    if (!hero) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const y = Math.min(window.scrollY, 700);
        hero.style.setProperty('--hero-py', `${y * 0.06}px`);
        hero.style.setProperty('--hero-py-slow', `${y * 0.03}px`);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => { cancelAnimationFrame(raf); window.removeEventListener('scroll', onScroll); hero.style.removeProperty('--hero-py'); hero.style.removeProperty('--hero-py-slow'); };
  }, []);

  const gate = (dest: string) => {
    if (loading) return;
    router.push(user ? dest : `/login?next=${encodeURIComponent(dest)}`);
  };
  const gateLink = (dest: string) => (e: React.MouseEvent) => { e.preventDefault(); gate(dest); };

  const testimonials = landing?.testimonials?.length ? landing.testimonials : [
    { _id: 't1', customerName: 'Ananya Sharma', message: 'The age-wise options made it so easy to find the right fit for my baby. Everything feels incredibly soft.', rating: 5, title: 'Mom of a 2-year-old' },
    { _id: 't2', customerName: 'Rhea Mehta', message: 'Beautiful prints, thoughtful packaging and the gift note was such a lovely touch for my niece’s birthday.', rating: 5, title: 'Aunt of a 6-month-old' },
    { _id: 't3', customerName: 'Priya Nair', message: 'Finally, kidswear that feels special without being scratchy or overdone. We keep coming back.', rating: 5, title: 'Mom of two' },
  ];
  const faqs = landing?.faqs?.length ? landing.faqs : [
    { _id: 'f1', question: 'How do I choose the right age variant?', answer: 'Use the age filter on the shop page or select the age option on a product page. Each variant shows its own price and availability.' },
    { _id: 'f2', question: 'Are prices different for different age groups?', answer: 'Yes. Each age variant is a separate option with its own price, stock, and availability, so you always see the correct price for the age you choose.' },
    { _id: 'f3', question: 'Do I need an account to shop?', answer: 'Yes. Please sign in or create an account to add items to your bag, checkout, and track your orders.' },
  ];
  const featured = products.length ? products.slice(0, 4) : FALLBACK_PRODUCTS;
  const words = ['GOTS-certified cotton', 'Age-perfect fit', 'Hand-illustrated prints', 'Gift wrap available', '0–16 years', 'Small-batch quality'];

  return (
    <div className="home">
      {/* HERO */}
      <section className="hero" id="hero">
        <div className="wrap hero-grid">
          <div className="hero-copy">
            <span className="hero-pill hero-enter"><Icon name="sparkle" size={15} /> Lavender &amp; Milk · New Season</span>
            <h1 className="hero-enter hero-enter-d1">Little things.<br /><em>Big love.</em></h1>
            <p className="hero-sub hero-enter hero-enter-d2">Thoughtfully made babycare and kidswear for every tiny chapter — soft on delicate skin, joyful to wear, and priced for the exact age you need.</p>
            <div className="hero-actions hero-enter hero-enter-d3">
              <a href="/shop" onClick={gateLink('/shop')} className="btn btn-primary btn-lg">Shop the collection <Icon name="arrow" size={18} /></a>
              <a href="#growing" className="btn btn-outline btn-lg">Explore by age <Icon name="chevron" size={17} /></a>
            </div>
            <div className="hero-trust hero-enter hero-enter-d4">
              <div><strong>0–16 yrs</strong><span>Age-specific fits</span></div>
              <div className="divider" />
              <div><strong>GOTS cotton</strong><span>Kind to skin</span></div>
              <div className="divider" />
              <div><strong>4.9 ★</strong><span>Parent approved</span></div>
            </div>
          </div>

          <div className="hero-visual hero-visual-enter">
            <div className="hero-blob hero-parallax-slow" aria-hidden="true" />
            <div className="hero-photo hero-parallax">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/ref/feat-2.png" alt="Child in a cream dress with blush ruffles among paper flowers" fetchPriority="high" />
            </div>
            <div className="hero-float-card">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/ref/col-newborn.webp" alt="Newborn essentials" />
              <div>
                <span className="badge badge-blush">Bestseller</span>
                <strong>Newborn Essentials</strong>
                <small>From ₹890 · Shop now →</small>
              </div>
            </div>
            <div className="hero-sticker" aria-hidden="true">
              <Icon name="heart" size={18} fill /> <span>Made with<br />extra care</span>
            </div>
          </div>
        </div>
      </section>

      <div className="marquee" aria-hidden="true">
        <div className="marquee-track">
          {[...words, ...words].map((w, i) => <span key={i}>✦ &nbsp;{w}</span>)}
        </div>
      </div>

      {/* GROWING UP — interactive age selector */}
      <section className="section-block" id="growing" style={{ background: STAGES[stage].tint, transition: 'background .5s ease' }}>
        <div className="wrap">
          <div className="section-head reveal">
            <div>
              <p className="eyebrow">Chapter by chapter</p>
              <h2>Growing up, <span className="editorial" style={{ color: 'rgb(var(--brand-700))' }}>beautifully.</span></h2>
              <p>Six little chapters, each with its own colours, fabrics and fit. Tap an age to see what we’ve made for them.</p>
            </div>
            <a href="/shop" onClick={gateLink('/shop')} className="btn btn-outline btn-sm">Shop all ages <Icon name="arrow" size={15} /></a>
          </div>

          <div className="stages-tabs reveal" role="tablist" aria-label="Choose an age stage">
            {STAGES.map((s, i) => (
              <button key={s.name} role="tab" aria-selected={stage === i} className={`stage-tab ${stage === i ? 'active' : ''}`} onClick={() => setStage(i)}>
                <strong>{s.name}</strong><span>{s.range}</span>
              </button>
            ))}
          </div>

          <div className="stage-showcase reveal">
            <div className="stage-visual">
              {STAGES.map((s, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={i} src={s.img} alt={`${s.name} clothing edit`} className={stage === i ? 'on' : ''} loading="lazy" />
              ))}
              <span className="stage-visual-tag"><Icon name="sparkle" size={15} /> {STAGES[stage].name} · {STAGES[stage].range}</span>
            </div>
            <div className="stage-detail">
              <span className="badge badge-brand">Sizes {STAGES[stage].sizes}</span>
              <p className="stage-quote editorial">“{STAGES[stage].quote}”</p>
              <h3>{STAGES[stage].name} edits</h3>
              <p className="muted">{STAGES[stage].text}</p>
              <a href={`/shop?ageGroup=${encodeURIComponent(STAGES[stage].ageParam)}`}
                onClick={gateLink(`/shop?ageGroup=${encodeURIComponent(STAGES[stage].ageParam)}`)}
                className="btn btn-dark">Shop {STAGES[stage].name} <Icon name="arrow" size={17} /></a>
            </div>
          </div>
        </div>
      </section>

      {/* CATEGORIES — bento */}
      <section className="section-block">
        <div className="wrap">
          <div className="section-head reveal">
            <div>
              <p className="eyebrow">Browse by need</p>
              <h2>Everything for their <span className="editorial" style={{ color: 'rgb(var(--brand-700))' }}>everyday.</span></h2>
            </div>
            <a href="/shop" onClick={gateLink('/shop')} className="textlink">View full catalog →</a>
          </div>
          <div className="bento-grid reveal stagger">
            {CATEGORY_TILES.map((c, i) => (
              <a key={c.name} href={`/shop?category=${encodeURIComponent(c.slug)}`} onClick={gateLink(`/shop?category=${encodeURIComponent(c.slug)}`)} className={`bento-tile ${c.size} ${c.tone}`}>
                <div className="bento-copy">
                  <span className="badge" style={{ background: 'rgba(255,255,255,.75)', color: 'var(--ink)' }}>0{i + 1}</span>
                  <h3>{c.name}</h3>
                  <p>{c.desc}</p>
                  <span className="bento-cta">Explore <Icon name="arrow" size={16} /></span>
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={c.img} alt={c.name} loading="lazy" />
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* FEATURED PRODUCTS */}
      <section className="section-block" style={{ background: '#fff' }}>
        <div className="wrap">
          <div className="section-head reveal">
            <div>
              <p className="eyebrow">Loved by parents</p>
              <h2>Small things, <span className="editorial" style={{ color: 'rgb(var(--brand-700))' }}>big favourites.</span></h2>
              <p>Every price shown is for the exact age variant — no surprises at checkout.</p>
            </div>
            <a href="/shop" onClick={gateLink('/shop')} className="btn btn-outline btn-sm">Shop all products <Icon name="arrow" size={15} /></a>
          </div>
          <div className="home-product-grid reveal stagger">
            {featured.map((p: any, i: number) => (
              p.slug
                ? <ProductCard key={p._id || i} product={p} onNotify={setToast} badge={i === 0 ? 'Bestseller' : undefined} />
                : <div key={p._id || i} className="featured-fallback card" onClick={() => gate('/shop')} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') gate('/shop'); }}>
                    <div className="ff-img"><img src={p.images?.[0]?.url} alt={p.name} /></div>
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

      {/* BRAND STORY — editorial, scroll-revealed */}
      <section className="campaign" id="campaign">
        <div className="wrap campaign-grid reveal">
          <div className="campaign-media">
            {SCENES.map((s, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i} src={s.img} alt={s.title} className={scene === i ? 'on' : ''} loading="lazy" />
            ))}
            <div className="campaign-media-label"><Icon name="sparkle" size={15} /> ShishuVan Editorial</div>
          </div>
          <div className="campaign-copy">
            <p className="eyebrow" style={{ color: 'var(--accent)' }}>{SCENES[scene].eyebrow}</p>
            <h2>{SCENES[scene].title}</h2>
            <p>{SCENES[scene].text}</p>
            <div className="campaign-dots" role="tablist" aria-label="Editorial stories">
              {SCENES.map((_, i) => (
                <button key={i} role="tab" aria-selected={scene === i} aria-label={`Story ${i + 1}`}
                  className={scene === i ? 'active' : ''} onClick={() => setScene(i)}>0{i + 1}</button>
              ))}
            </div>
            <a href="/shop" onClick={gateLink('/shop')} className="btn btn-blush" style={{ marginTop: 26 }}>Shop the edit <Icon name="arrow" size={17} /></a>
          </div>
        </div>
      </section>

      {/* VALUES */}
      <section className="section-block" id="craft">
        <div className="wrap">
          <div className="section-head reveal">
            <div>
              <p className="eyebrow">The ShishuVan promise</p>
              <h2>Drawn first. <span className="editorial" style={{ color: 'rgb(var(--brand-700))' }}>Sewn with care.</span></h2>
            </div>
          </div>
          <div className="values-grid reveal stagger">
            {[
              { icon: 'leaf' as const, title: 'Kind fabrics only', text: 'GOTS-certified cottons, tag-free necklines and flat seams. If it isn’t soft enough for a newborn nap, it doesn’t leave our atelier.' },
              { icon: 'sparkle' as const, title: 'Hand-drawn motifs', text: 'Stars, clouds and butterflies begin as pencil sketches, then become embroidery, prints and the little details children hunt for.' },
              { icon: 'shield' as const, title: 'Built for the next chapter', text: 'Adjustable waists, grow-with-me hems and quality that lasts through hand-me-downs and playground adventures.' },
            ].map(v => (
              <div key={v.title} className="value-card card">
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
          <div className="section-head reveal">
            <div>
              <p className="eyebrow">Words from home</p>
              <h2>What parents <span className="editorial" style={{ color: 'rgb(var(--brand-700))' }}>say.</span></h2>
            </div>
          </div>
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
            <p className="eyebrow">Good to know</p>
            <h2>Questions parents <span className="editorial" style={{ color: 'rgb(var(--brand-700))' }}>often ask.</span></h2>
            <p className="muted" style={{ marginTop: 14, maxWidth: '36ch' }}>Still wondering about sizing, delivery or gifting? We’re a message away on WhatsApp.</p>
            <a className="btn btn-outline btn-sm" style={{ marginTop: 20 }} href="https://wa.me/919999999999" target="_blank" rel="noreferrer"><Icon name="phone" size={16} /> Chat with us</a>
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

      {/* BRAND CLOSING — visual transition to shop */}
      <section className="brand-close">
        <div className="wrap brand-close-grid reveal">
          <div className="brand-close-media">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/ref/camp-2.webp" alt="Softly styled children's clothing, made to be loved and handed down" loading="lazy" />
            <div className="brand-close-note">
              <span className="editorial">for every little chapter</span>
            </div>
          </div>
          <div className="brand-close-copy">
            <p className="eyebrow">Made for the moments that matter</p>
            <h2>Ready for their <span className="editorial" style={{ color: 'rgb(var(--brand-700))' }}>next chapter?</span></h2>
            <p className="muted">Soft essentials, joyful outfits and thoughtful gifts — chosen by age, made with care, and ready to be loved.</p>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 28 }}>
              <a href="/shop" onClick={gateLink('/shop')} className="btn btn-primary btn-lg">Shop the collection <Icon name="arrow" size={18} /></a>
              <a href="#growing" className="btn btn-outline btn-lg">Find their age <Icon name="chevron" size={17} /></a>
            </div>
          </div>
        </div>
      </section>

      {/* NEWSLETTER */}
      <section className="newsletter">
        <div className="wrap newsletter-inner reveal">
          <div>
            <p className="eyebrow plain" style={{ color: 'rgb(var(--brand-700))' }}>Letters from the Van</p>
            <h2>First looks, tiny stories &amp; <span className="editorial">10% off</span> their first chapter.</h2>
            <p className="muted">Join our parent club for new drops, care notes and the occasional little surprise.</p>
          </div>
          <form onSubmit={(e) => { e.preventDefault(); setToast('Welcome to the story — we’ll be in touch.'); (e.target as HTMLFormElement).reset(); }}>
            <input type="email" className="input" required placeholder="Parent’s email address" aria-label="Email address" />
            <button className="btn btn-primary" type="submit">Join the club <Icon name="arrow" size={17} /></button>
          </form>
        </div>
      </section>

      <Toast message={toast} />

      <style jsx>{`
        .hero { background: var(--bg); padding: 58px 0 66px; position: relative; overflow: hidden; }
        .hero-grid { display: grid; grid-template-columns: 1.05fr .95fr; gap: 56px; align-items: center; }
        .hero-pill { display: inline-flex; align-items: center; gap: 8px; padding: 8px 16px; border-radius: 99px; background: #fff; border: 1px solid rgb(var(--brand-200)); color: rgb(var(--brand-700)); font-size: .78rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; box-shadow: 0 6px 20px rgb(139 92 246 / .08); }
        .hero h1 { font-size: clamp(3.2rem, 7vw, 5.8rem); line-height: .98; letter-spacing: -.055em; margin-top: 22px; }
        .hero h1 em { font-family: var(--font-serif); font-style: italic; font-weight: 500; color: var(--primary); letter-spacing: -.02em; }
        .hero-sub { color: var(--ink2); font-size: 1.08rem; line-height: 1.65; max-width: 46ch; margin-top: 22px; }
        .hero-actions { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 30px; }
        .hero-trust { display: flex; align-items: center; gap: 22px; margin-top: 42px; flex-wrap: wrap; }
        .hero-trust div:not(.divider) { display: flex; flex-direction: column; }
        .hero-trust strong { font-size: 1.05rem; font-weight: 700; }
        .hero-trust span { font-size: .78rem; color: var(--ink2); }
        .hero-trust .divider { width: 1px; height: 34px; background: var(--line); }
        .hero-visual { position: relative; min-height: 540px; display: flex; align-items: center; justify-content: center; }
        .hero-blob { position: absolute; width: 86%; height: 88%; border-radius: 46% 54% 62% 38% / 48% 42% 58% 52%; background: rgb(var(--blush-100)); transform: rotate(-6deg); right: -24px; top: 10px; }
        .hero-photo { position: relative; width: 86%; aspect-ratio: 4 / 5; border-radius: 36px; overflow: hidden; box-shadow: 0 28px 60px rgb(76 29 149 / .18); border: 6px solid #fff; }
        .hero-photo img { width: 100%; height: 100%; object-fit: cover; }
        .hero-float-card { position: absolute; left: -12px; bottom: 44px; background: #fff; border: 1px solid var(--line); border-radius: 20px; padding: 10px 16px 10px 10px; display: flex; align-items: center; gap: 12px; box-shadow: 0 20px 44px rgb(41 35 59 / .16); max-width: 270px; }
        .hero-float-card img { width: 62px; height: 62px; object-fit: cover; border-radius: 13px; flex: none; }
        .hero-float-card div { display: flex; flex-direction: column; align-items: flex-start; gap: 3px; }
        .hero-float-card strong { font-size: .86rem; }
        .hero-float-card small { font-size: .74rem; color: rgb(var(--brand-700)); font-weight: 600; }
        .hero-sticker { position: absolute; right: 8px; top: 34px; width: 96px; height: 96px; border-radius: 50%; background: var(--primary); color: #fff; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; text-align: center; transform: rotate(10deg); box-shadow: 0 14px 30px rgb(139 92 246 / .35); font-size: .7rem; font-weight: 700; line-height: 1.2; }
        .section-block { padding: 78px 0; }
        .stages-tabs { display: flex; gap: 10px; overflow-x: auto; padding-bottom: 8px; margin-bottom: 24px; scrollbar-width: thin; }
        .stage-tab { flex: 1 0 auto; min-width: 140px; text-align: left; background: rgb(255 255 255 / .72); border: 1px solid var(--line); border-radius: 18px; padding: 14px 18px; min-height: 70px; display: flex; flex-direction: column; gap: 2px; transition: all .25s; }
        .stage-tab strong { font-size: .98rem; font-weight: 700; color: var(--ink); }
        .stage-tab span { font-size: .78rem; color: var(--ink2); }
        .stage-tab:hover { border-color: rgb(var(--brand-300)); }
        .stage-tab.active { background: var(--ink); border-color: var(--ink); color: #fff; box-shadow: 0 12px 26px rgb(41 35 59 / .18); }
        .stage-tab.active strong { color: #fff; } .stage-tab.active span { color: rgb(var(--brand-200)); }
        .stage-showcase { display: grid; grid-template-columns: .85fr 1.15fr; gap: 42px; align-items: center; }
        .stage-visual { border-radius: 30px; overflow: hidden; aspect-ratio: 4 / 4.4; position: relative; background: #fff; box-shadow: 0 22px 50px rgb(41 35 59 / .13); }
        .stage-visual img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0; transition: opacity .5s ease; }
        .stage-visual img.on { opacity: 1; }
        .stage-visual-tag { position: absolute; left: 16px; bottom: 16px; display: inline-flex; align-items: center; gap: 7px; padding: 9px 15px; border-radius: 99px; background: rgb(255 255 255 / .94); font-size: .8rem; font-weight: 700; color: var(--ink); }
        .stage-detail { padding: 8px 0; }
        .stage-quote { font-size: clamp(1.8rem, 3.4vw, 2.7rem); line-height: 1.15; margin: 18px 0 10px; color: rgb(var(--brand-700)); }
        .stage-detail h3 { font-size: clamp(1.6rem, 2.8vw, 2.2rem); margin-bottom: 12px; }
        .stage-detail p.muted { max-width: 48ch; line-height: 1.7; }
        .stage-detail .btn { margin-top: 24px; }
        .bento-grid { display: grid; grid-template-columns: repeat(4, 1fr); grid-auto-rows: 230px; gap: 18px; }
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
        .campaign { background: #2E1065; color: #fff; padding: 80px 0; overflow: hidden; position: relative; }
        .campaign::before { content: ""; position: absolute; left: -100px; bottom: -140px; width: 380px; height: 380px; border-radius: 50%; background: rgb(255 184 200 / .14); }
        .campaign-grid { display: grid; grid-template-columns: .95fr 1.05fr; gap: 60px; align-items: center; position: relative; z-index: 1; }
        .campaign-media { border-radius: 32px; overflow: hidden; aspect-ratio: 4 / 4.5; position: relative; background: #4C1D95; border: 6px solid rgb(255 255 255 / .12); }
        .campaign-media img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0; transform: scale(1.05); transition: opacity .6s ease, transform 1.1s cubic-bezier(.2,.8,.2,1); }
        .campaign-media img.on { opacity: 1; }
        .campaign-grid.in .campaign-media img.on { transform: scale(1); }
        .campaign-copy > * { opacity: 0; transform: translateY(12px); transition: opacity .5s ease, transform .5s cubic-bezier(.2,.8,.2,1); }
        .campaign-grid.in .campaign-copy > * { opacity: 1; transform: none; }
        .campaign-grid.in .campaign-copy > *:nth-child(2) { transition-delay: .07s; }
        .campaign-grid.in .campaign-copy > *:nth-child(3) { transition-delay: .14s; }
        .campaign-grid.in .campaign-copy > *:nth-child(4) { transition-delay: .21s; }
        .campaign-grid.in .campaign-copy > *:nth-child(5) { transition-delay: .28s; }
        .campaign-media-label { position: absolute; left: 18px; bottom: 18px; display: inline-flex; align-items: center; gap: 7px; padding: 9px 15px; border-radius: 99px; background: rgb(255 255 255 / .92); color: var(--ink); font-size: .78rem; font-weight: 700; }
        .campaign-copy h2 { color: #fff; font-size: clamp(2.2rem, 4.5vw, 3.6rem); margin: 14px 0 16px; max-width: 16ch; }
        .campaign-copy > p:not(.eyebrow) { color: rgb(237 230 255 / .88); max-width: 46ch; font-size: 1.04rem; line-height: 1.7; }
        .campaign-dots { display: flex; gap: 10px; margin-top: 28px; }
        .campaign-dots button { width: 44px; height: 44px; min-height: 44px; border-radius: 50%; border: 1px solid rgb(255 255 255 / .4); background: transparent; color: #fff; font-size: .82rem; font-weight: 700; }
        .campaign-dots button.active { background: var(--accent); border-color: var(--accent); color: var(--ink); }
        .values-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; }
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
        .faq-layout { display: grid; grid-template-columns: .8fr 1.2fr; gap: 56px; align-items: start; }
        .faq-layout h2 { font-size: clamp(1.9rem, 3.4vw, 2.7rem); margin-top: 12px; }
        .faq-list { display: grid; gap: 12px; }
        .faq-item { padding: 0 20px; }
        .faq-item summary { list-style: none; cursor: pointer; display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 18px 0; font-weight: 600; font-size: .98rem; }
        .faq-item summary::-webkit-details-marker { display: none; }
        .faq-item summary svg { color: rgb(var(--brand-700)); transition: transform .25s; flex: none; }
        .faq-item[open] summary svg { transform: rotate(45deg); }
        .faq-item p { padding-bottom: 18px; font-size: .92rem; line-height: 1.7; }
        .brand-close { padding: 84px 0 40px; background: var(--bg); overflow: hidden; }
        .brand-close-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 48px; align-items: center; }
        .brand-close-media { position: relative; border-radius: 32px; overflow: hidden; aspect-ratio: 4 / 4.6; background: rgb(var(--brand-100)); box-shadow: 0 24px 56px rgb(76 29 149 / .14); }
        .brand-close-media img { width: 100%; height: 100%; object-fit: cover; transition: transform 1.2s cubic-bezier(.2,.8,.2,1); }
        .brand-close-grid.in .brand-close-media img { transform: scale(1.03); }
        .brand-close-note { position: absolute; right: 18px; bottom: 18px; background: rgb(255 255 255 / .92); color: rgb(var(--brand-700)); padding: 10px 18px; border-radius: 999px; font-size: 1.05rem; box-shadow: 0 10px 24px rgb(41 35 59 / .1); }
        .brand-close-copy h2 { font-size: clamp(2rem, 4vw, 3.2rem); margin: 14px 0 16px; max-width: 14ch; line-height: 1.05; }
        .brand-close-copy p.muted { max-width: 44ch; font-size: 1.02rem; line-height: 1.75; }
        .newsletter { background: rgb(var(--blush-100)); padding: 58px 0; margin-top: 20px; }
        .newsletter-inner { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; align-items: center; }
        .newsletter h2 { font-size: clamp(1.8rem, 3.2vw, 2.5rem); margin: 12px 0 10px; max-width: 24ch; }
        .newsletter form { display: flex; gap: 10px; flex-wrap: wrap; }
        .newsletter input { flex: 1; min-width: 220px; }
        @media (max-width: 1080px) { .home-product-grid { grid-template-columns: repeat(2, 1fr); } .bento-grid { grid-template-columns: repeat(2, 1fr); } .bento-tile.wide { grid-column: span 2; } }
        @media (max-width: 860px) {
          .hero-grid, .stage-showcase, .campaign-grid, .faq-layout, .newsletter-inner { grid-template-columns: 1fr; }
          .hero { padding: 36px 0 48px; } .hero-visual { min-height: 400px; }
          .hero-float-card { left: 0; bottom: 10px; } .hero-sticker { width: 82px; height: 82px; right: 0; top: 8px; }
          .campaign-media { aspect-ratio: 16 / 11; }
          .values-grid { grid-template-columns: 1fr; }
          .section-block { padding: 56px 0; }
        }
        @media (max-width: 560px) {
          .home-product-grid { grid-template-columns: 1fr; }
          .bento-grid { grid-template-columns: 1fr; grid-auto-rows: 210px; }
          .bento-tile.big, .bento-tile.wide { grid-column: span 1; grid-row: span 1; }
          .bento-tile img { width: 48%; }
          .hero-trust { gap: 14px; } .hero-trust .divider { display: none; }
        }
      `}</style>
    </div>
  );
}
