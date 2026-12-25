'use client';

import { useRef, useState } from 'react';
import {
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from 'framer-motion';
import { Icon } from '@/components/ui';
import { formatINR } from '@/lib/api';

const STORY_CHAPTERS = [
  {
    num: '01',
    eyebrow: 'The Bloom Edit · SS ’26',
    title: 'A garden you can wear.',
    text: 'Oversized paper blooms, hand-ruffled tulle and dresses made to twirl in. Every piece begins as an illustration in our atelier, then becomes something they can actually live in.',
    detail: 'Hand-ruffled tulle · Paper-bloom prints',
    img: '/images/ref/camp-0.png',
    inset: '/images/ref/prod-muslin.webp',
    insetLabel: 'From sketch to stitch',
  },
  {
    num: '02',
    eyebrow: 'Twilight Stories',
    title: 'Drama they can actually play in.',
    text: 'Deep indigo tulle layered over soft cotton lining. No scratchy seams, no glitter that sheds — just magic tough enough to survive the playground and the bedtime encore.',
    detail: 'Soft cotton lining · Play-tested seams',
    img: '/images/ref/camp-1.png',
    inset: '/images/ref/prod-duo.webp',
    insetLabel: 'Made for make-believe',
  },
  {
    num: '03',
    eyebrow: 'Made to be handed down',
    title: 'For this chapter & the next.',
    text: 'Reinforced knees, adjustable waists and fabrics that soften with every wash. Thoughtfully made for little ones now, and the next child who gets to love them too.',
    detail: 'Reinforced knees · Grow-with-me hems',
    img: '/images/ref/camp-2.webp',
    inset: '/images/ref/prod-romper.webp',
    insetLabel: 'Loved twice over',
  },
];

const CENTERS = [0.16, 0.5, 0.84];
const HALF = 0.21;
const FADE = 0.09;

function chapterWeight(v: number, i: number) {
  const d = Math.abs(v - CENTERS[i]);
  if (d <= HALF - FADE) return 1;
  if (d >= HALF + FADE) return 0;
  return 1 - (d - (HALF - FADE)) / (2 * FADE);
}

function useChapterMotion(progress: MotionValue<number>, index: number) {
  const opacity = useTransform(progress, v => chapterWeight(v, index));
  const y = useTransform(progress, v => (1 - chapterWeight(v, index)) * (v < CENTERS[index] ? 38 : -38));
  const scale = useTransform(progress, v => 1.14 - 0.12 * chapterWeight(v, index));
  return { opacity, y, scale };
}

const spring = { stiffness: 220, damping: 34, mass: 0.25 };

/* -------------------------------------------------------------------------- */
/* 1. HERO — layered, scroll-linked parallax                                   */
/* -------------------------------------------------------------------------- */
export function HeroVisualLayers() {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const p = useSpring(scrollYProgress, spring);

  const blobY = useTransform(p, [0, 1], [0, 140]);
  const blobScale = useTransform(p, [0, 1], [1, 1.18]);
  const blobRotate = useTransform(p, [0, 1], [0, 12]);
  const photoY = useTransform(p, [0, 1], [0, -80]);
  const photoScale = useTransform(p, [0, 1], [1, 1.08]);
  const cardY = useTransform(p, [0, 1], [0, -165]);
  const cardRotate = useTransform(p, [0, 1], [0, -6]);
  const stickerY = useTransform(p, [0, 1], [0, -125]);
  const stickerRotate = useTransform(p, [0, 1], [0, 14]);
  const washOpacity = useTransform(p, [0, 1], [0, 0.5]);

  if (reduced) {
    return (
      <div className="hero-visual" ref={ref}>
        <div className="hero-blob" aria-hidden="true" />
        <div className="hero-photo">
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
    );
  }

  return (
    <motion.div className="hero-visual" ref={ref}>
      <motion.div className="hero-layer-wash" style={{ opacity: washOpacity }} aria-hidden="true" />
      <motion.div className="hero-blob" aria-hidden="true" style={{ y: blobY, scale: blobScale, rotate: blobRotate }} />
      <motion.div className="hero-photo" style={{ y: photoY, scale: photoScale }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/ref/feat-2.png" alt="Child in a cream dress with blush ruffles among paper flowers" fetchPriority="high" />
      </motion.div>
      <motion.div className="hero-float-card" style={{ y: cardY, rotate: cardRotate }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/ref/col-newborn.webp" alt="Newborn essentials" />
        <div>
          <span className="badge badge-blush">Bestseller</span>
          <strong>Newborn Essentials</strong>
          <small>From ₹890 · Shop now →</small>
        </div>
      </motion.div>
      <motion.div className="hero-sticker" aria-hidden="true" style={{ y: stickerY, rotate: stickerRotate }}>
        <Icon name="heart" size={18} fill /> <span>Made with<br />extra care</span>
      </motion.div>
    </motion.div>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. BRAND STORY — one prominent sticky, scroll-driven narrative              */
/* -------------------------------------------------------------------------- */
export function BrandStory({ gate }: { gate: (dest: string) => void }) {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const [active, setActive] = useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const p = useSpring(scrollYProgress, spring);

  useMotionValueEvent(p, 'change', v => {
    const next = v < 0.36 ? 0 : v < 0.7 ? 1 : 2;
    setActive(prev => (prev === next ? prev : next));
  });

  const railScale = useTransform(p, [0, 1], [0.06, 1]);
  const glowY = useTransform(p, [0, 1], [-110, 140]);
  const glowScale = useTransform(p, [0, 1], [0.85, 1.35]);
  const numeralY = useTransform(p, [0, 1], [60, -60]);
  const numeralOpacity = useTransform(p, [0, 0.15, 0.85, 1], [0.2, 0.42, 0.42, 0.2]);
  const insetX = useTransform(p, [0, 1], [70, -70]);
  const insetRotate = useTransform(p, [0, 1], [-4, 4]);

  const visual0 = useChapterMotion(p, 0);
  const visual1 = useChapterMotion(p, 1);
  const visual2 = useChapterMotion(p, 2);
  const visuals = [visual0, visual1, visual2];
  const copy0 = useChapterMotion(p, 0);
  const copy1 = useChapterMotion(p, 1);
  const copy2 = useChapterMotion(p, 2);
  const copies = [copy0, copy1, copy2];

  const jumpTo = (i: number) => {
    const el = ref.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const travel = el.offsetHeight - (window.innerHeight - 74);
    window.scrollTo({ top: top + travel * CENTERS[i], behavior: reduced ? 'auto' : 'smooth' });
  };

  if (reduced) {
    return (
      <section className="st-story-static" id="campaign" aria-label="Our story">
        <div className="wrap">
          <p className="eyebrow" style={{ color: 'var(--accent)' }}>ShishuVan · Our Story</p>
          <h2 style={{ color: '#fff', fontSize: 'clamp(2rem, 4vw, 3.2rem)', marginBottom: 36 }}>Three chapters, one little promise.</h2>
          <div className="st-story-static-grid">
            {STORY_CHAPTERS.map(c => (
              <article key={c.num} className="st-story-static-card">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={c.img} alt={c.title} loading="lazy" />
                <div>
                  <p className="eyebrow" style={{ color: 'var(--accent)' }}>{c.eyebrow}</p>
                  <h3>{c.title}</h3>
                  <p>{c.text}</p>
                  <small>{c.detail}</small>
                </div>
              </article>
            ))}
          </div>
          <button type="button" className="btn btn-blush" style={{ marginTop: 32 }} onClick={() => gate('/shop')}>
            Shop the edit <Icon name="arrow" size={17} />
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="st-story" ref={ref} id="campaign" aria-label="Our story, told as you scroll">
      <div className="st-story-sticky">
        <motion.div className="st-story-glow" aria-hidden="true" style={{ y: glowY, scale: glowScale }} />
        <motion.div className="st-story-numeral" aria-hidden="true" style={{ y: numeralY, opacity: numeralOpacity }}>
          {STORY_CHAPTERS[active].num}
        </motion.div>

        <div className="wrap st-story-grid">
          <div className="st-story-stage">
            {STORY_CHAPTERS.map((c, i) => (
              <motion.div key={c.num} className="st-story-shot" style={{ opacity: visuals[i].opacity }}>
                <motion.div className="st-story-shot-img" style={{ scale: visuals[i].scale, y: visuals[i].y }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={c.img} alt={c.title} loading={i === 0 ? 'eager' : 'lazy'} />
                </motion.div>
                <motion.div className="st-story-inset" style={{ x: insetX, rotate: insetRotate }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={c.inset} alt={c.insetLabel} loading="lazy" />
                  <span>{c.insetLabel}</span>
                </motion.div>
              </motion.div>
            ))}
            <div className="st-story-stage-label"><Icon name="sparkle" size={15} /> ShishuVan Editorial</div>
          </div>

          <div className="st-story-right">
            <div className="st-story-copy-wrap">
              {STORY_CHAPTERS.map((c, i) => (
                <motion.div
                  key={c.num}
                  className="st-story-copy"
                  style={{ opacity: copies[i].opacity, y: copies[i].y, pointerEvents: active === i ? 'auto' : 'none' }}
                  aria-hidden={active !== i}
                >
                  <p className="eyebrow" style={{ color: 'var(--accent)' }}>{c.num} / 03 · {c.eyebrow}</p>
                  <h2>{c.title}</h2>
                  <p>{c.text}</p>
                  <div className="st-story-detail"><Icon name="check" size={15} /> {c.detail}</div>
                  <a href="/shop" onClick={e => { e.preventDefault(); gate('/shop'); }} className="btn btn-blush">
                    Shop the edit <Icon name="arrow" size={17} />
                  </a>
                </motion.div>
              ))}
            </div>

            <div className="st-story-progress">
              <div className="st-story-progress-track" aria-hidden="true">
                <motion.div className="st-story-progress-fill" style={{ scaleX: railScale }} />
              </div>
              <div className="st-story-progress-steps" role="tablist" aria-label="Story chapters">
                {STORY_CHAPTERS.map((c, i) => (
                  <button key={c.num} type="button" role="tab" aria-selected={active === i}
                    className={active === i ? 'active' : ''} onClick={() => jumpTo(i)}>
                    <strong>{c.num}</strong><span>{c.eyebrow.split('·')[0].trim()}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. PRODUCT SHOWCASE — scroll-driven imagery, text & background evolution   */
/* -------------------------------------------------------------------------- */
export function ProductShowcase({
  products,
  gate,
}: {
  products: any[];
  gate: (dest: string) => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const [active, setActive] = useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const p = useSpring(scrollYProgress, spring);

  const items = (products.length ? products.slice(0, 3) : []).map((p: any) => ({
    name: p.name,
    desc: p.shortDescription || p.description || 'Thoughtfully made for little ones.',
    age: p.displayVariant?.ageGroupLabel || p.variants?.[0]?.ageGroupLabel || 'Age-specific fit',
    price: p.displayVariant?.price || p.variants?.[0]?.price || 0,
    img: p.images?.[0]?.url || '/images/ref/prod-muslin.webp',
    slug: p.slug,
  }));

  const showcaseItems = items.length === 3 ? items : [
    { name: 'Starlight Muslin Wrap Set', desc: 'Newborn · GOTS cotton muslin', age: '0–3M', price: 1490, img: '/images/ref/prod-muslin.webp', slug: '' },
    { name: 'Meadow Explorer Romper', desc: 'Toddlers · reinforced knees', age: '1–3Y', price: 1890, img: '/images/ref/prod-romper.webp', slug: '' },
    { name: 'Garden Party Duo Set', desc: 'Big Kids · dress + blazer set', age: '7–9Y', price: 2990, img: '/images/ref/prod-duo.webp', slug: '' },
  ];

  useMotionValueEvent(p, 'change', v => {
    const next = v < 0.36 ? 0 : v < 0.68 ? 1 : 2;
    setActive(prev => (prev === next ? prev : next));
  });

  const bg = useTransform(p, [0, 0.5, 1], ['#EFE7FF', '#FFE8EE', '#E5F5EC']);
  const stageY = useTransform(p, [0, 1], [70, -70]);
  const stageScale = useTransform(p, [0, 0.5, 1], [0.92, 1.02, 0.94]);
  const stageRotate = useTransform(p, [0, 1], [-4, 4]);
  const ringX = useTransform(p, [0, 1], [-90, 90]);
  const ringY = useTransform(p, [0, 1], [40, -60]);
  const bigNumY = useTransform(p, [0, 1], [50, -50]);
  const copy0 = useChapterMotion(p, 0);
  const copy1 = useChapterMotion(p, 1);
  const copy2 = useChapterMotion(p, 2);
  const copies = [copy0, copy1, copy2];

  if (reduced) {
    return (
      <section className="st-showcase-static" aria-label="Featured pieces">
        <div className="wrap">
          <p className="eyebrow">Scroll the edit</p>
          <h2>Pieces made for <span className="editorial" style={{ color: 'rgb(var(--brand-700))' }}>their world.</span></h2>
          <div className="st-showcase-static-grid">
            {showcaseItems.map((it, i) => (
              <article key={i} className="card st-showcase-static-card">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={it.img} alt={it.name} loading="lazy" />
                <div>
                  <span className="badge badge-brand">{it.age}</span>
                  <h3>{it.name}</h3>
                  <p className="muted">{it.desc}</p>
                  <div className="ff-bottom"><strong>{formatINR(it.price)}</strong>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => gate(it.slug ? `/product/${it.slug}` : '/shop')}>
                      Shop now <Icon name="arrow" size={15} />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    );
  }

  return (
    <motion.section className="st-showcase" ref={ref} style={{ backgroundColor: bg }} aria-label="Featured pieces">
      <motion.div className="st-showcase-ring" aria-hidden="true" style={{ x: ringX, y: ringY }} />
      <motion.div className="st-showcase-num" aria-hidden="true" style={{ y: bigNumY }}>
        {showcaseItems[active].name.split(' ')[0].toUpperCase()}
      </motion.div>
      <div className="wrap st-showcase-inner">
        <div className="st-showcase-head">
          <p className="eyebrow">Scroll the edit</p>
          <h2>Pieces made for <span className="editorial" style={{ color: 'rgb(var(--brand-700))' }}>their world.</span></h2>
          <p className="muted">Keep scrolling to meet three favourites — then shop the full collection below.</p>
        </div>

        <div className="st-showcase-grid">
          <div className="st-showcase-visual">
            <motion.div className="st-showcase-frame" style={{ y: stageY, scale: stageScale, rotate: stageRotate }}>
              {showcaseItems.map((it, i) => (
                <motion.div key={i} className="st-showcase-shot" style={{ opacity: copies[i].opacity }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={it.img} alt={it.name} loading={i === 0 ? 'eager' : 'lazy'} />
                </motion.div>
              ))}
              <div className="st-showcase-badge"><Icon name="sparkle" size={15} /> {showcaseItems[active].age}</div>
            </motion.div>
          </div>

          <div className="st-showcase-copy-wrap">
            {showcaseItems.map((it, i) => (
              <motion.div key={i} className="st-showcase-copy"
                style={{ opacity: copies[i].opacity, y: copies[i].y, pointerEvents: active === i ? 'auto' : 'none' }}
                aria-hidden={active !== i}>
                <span className="st-showcase-index">0{i + 1} / 03</span>
                <h3>{it.name}</h3>
                <p className="muted">{it.desc}</p>
                <div className="ff-bottom"><strong>{formatINR(it.price)}</strong>
                  <button type="button" className="btn btn-primary" onClick={() => gate(it.slug ? `/product/${it.slug}` : '/shop')}>
                    Shop this piece <Icon name="arrow" size={17} />
                  </button>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </div>
    </motion.section>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. CLOSING — scroll-driven visual transition into the final shopping CTA    */
/* -------------------------------------------------------------------------- */
export function ClosingTransition({ gate }: { gate: (dest: string) => void }) {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const p = useSpring(scrollYProgress, spring);

  const panelBg = useTransform(p, [0, 0.45, 1], ['#F1EAFF', '#6D28D9', '#2E1065']);
  const panelScale = useTransform(p, [0, 0.5, 1], [0.86, 1, 1.04]);
  const panelRadius = useTransform(p, [0, 0.5, 1], [64, 28, 20]);
  const imgY = useTransform(p, [0, 1], [-70, 70]);
  const imgScale = useTransform(p, [0, 1], [1.2, 1]);
  const copyY = useTransform(p, [0, 1], [60, -30]);
  const ctaOpacity = useTransform(p, [0.35, 0.62], [0, 1]);
  const ctaPointer = useTransform(p, v => (v > 0.42 ? 'auto' : 'none'));
  const noteY = useTransform(p, [0, 1], [40, -40]);

  if (reduced) {
    return (
      <section className="st-close-static">
        <div className="wrap st-close-static-grid">
          <div className="st-close-static-img">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/ref/camp-2.webp" alt="Softly styled children's clothing" loading="lazy" />
            <span className="editorial">for every little chapter</span>
          </div>
          <div>
            <p className="eyebrow" style={{ color: 'var(--accent)' }}>Made for the moments that matter</p>
            <h2>Ready for their <span className="editorial" style={{ color: 'var(--accent)' }}>next chapter?</span></h2>
            <p>Soft essentials, joyful outfits and thoughtful gifts — chosen by age, made with care.</p>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 28 }}>
              <button type="button" className="btn btn-blush btn-lg" onClick={() => gate('/shop')}>Shop the collection <Icon name="arrow" size={18} /></button>
              <a className="btn btn-outline btn-lg" style={{ color: '#fff', borderColor: 'rgb(255 255 255 / .5)' }} href="#growing">Find their age <Icon name="chevron" size={17} /></a>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <motion.section className="st-close" ref={ref} aria-label="Start shopping">
      <motion.div className="st-close-panel" style={{ backgroundColor: panelBg, scale: panelScale, borderRadius: panelRadius }}>
        <div className="wrap st-close-grid">
          <div className="st-close-media">
            <motion.div className="st-close-media-inner" style={{ y: imgY, scale: imgScale }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/ref/camp-2.webp" alt="Softly styled children's clothing, made to be loved and handed down" loading="lazy" />
            </motion.div>
            <motion.div className="st-close-note" style={{ y: noteY }}>
              <span className="editorial">for every little chapter</span>
            </motion.div>
          </div>
          <motion.div className="st-close-copy" style={{ y: copyY }}>
            <p className="eyebrow" style={{ color: 'var(--accent)' }}>Made for the moments that matter</p>
            <h2>Ready for their <span className="editorial" style={{ color: 'var(--accent)' }}>next chapter?</span></h2>
            <p>Soft essentials, joyful outfits and thoughtful gifts — chosen by age, made with care, and ready to be loved.</p>
            <motion.div className="st-close-actions" style={{ opacity: ctaOpacity, pointerEvents: ctaPointer }}>
              <button type="button" className="btn btn-blush btn-lg" onClick={() => gate('/shop')}>Shop the collection <Icon name="arrow" size={18} /></button>
              <a className="btn btn-outline btn-lg" style={{ color: '#fff', borderColor: 'rgb(255 255 255 / .5)' }} href="#growing">Find their age <Icon name="chevron" size={17} /></a>
            </motion.div>
          </motion.div>
        </div>
      </motion.div>
    </motion.section>
  );
}
