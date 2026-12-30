'use client';

import { useEffect, useRef, useState } from 'react';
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
import { ProductImage } from '@/components/ProductImage';
import { DEFAULT_HOME_CONTENT, useSiteContent, type HeadingGroup, type ShowcaseItem, type StoryChapter } from '@/lib/siteContent';

type Gate = (dest: string) => void;

const spring = { stiffness: 220, damping: 34, mass: 0.25 };

function safeInsetHref(link: string | undefined) {
  if (!link) return '/shop';
  if (link.startsWith('/') && !link.startsWith('//') && !link.includes('..')) return link;
  if (/^#[a-zA-Z0-9_-]+$/.test(link)) return link;
  try {
    const url = new URL(link);
    if (url.protocol === 'https:') return url.toString();
  } catch {}
  return '/shop';
}

/** Tracks compact viewports so parallax travel stays proportional on small screens. */
function useCompactViewport() {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 900px)');
    const update = () => setCompact(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return compact;
}

function centersFor(count: number) {
  return Array.from({ length: count }, (_, i) => (i + 0.5) / count);
}

/**
 * Disjoint opacity envelopes: adjacent chapters can never be visible at the
 * same time. Each chapter is fully opaque around its center and fades to zero
 * exactly at the boundary with its neighbour, so transitions cross through a
 * brief clean handoff instead of stacking two text layers.
 */
function chapterWeight(v: number, index: number, count: number) {
  if (count <= 1) return 1;
  const step = 1 / count;
  const center = (index + 0.5) * step;
  const p = Math.min(1, Math.max(0, v));
  // First and last chapters stay opaque at their respective section ends.
  const d = index === 0 ? Math.max(0, p - center)
    : index === count - 1 ? Math.max(0, center - p)
    : Math.abs(p - center);
  const hold = step * 0.30;
  const edge = step * 0.5;
  if (d <= hold) return 1;
  if (d >= edge) return 0;
  return 1 - (d - hold) / (edge - hold);
}

function activeChapter(v: number, count: number) {
  return Math.max(0, Math.min(count - 1, Math.floor(v * count)));
}

/** Shared pinning, scroll progression, chapter state and step navigation for
 *  both Brand Story and Product Showcase. No scroll hijacking: the section is
 *  simply tall, with a sticky viewport and progress derived from native scroll. */
function usePinnedChapterSequence(count: number) {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const [active, setActive] = useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const p = useSpring(scrollYProgress, spring);

  useMotionValueEvent(p, 'change', v => {
    const next = activeChapter(v, count);
    setActive(prev => (prev === next ? prev : next));
  });

  const jumpTo = (i: number) => {
    const el = ref.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const travel = Math.max(0, el.offsetHeight - window.innerHeight);
    window.scrollTo({ top: top + travel * centersFor(count)[i], behavior: reduced ? 'auto' : 'smooth' });
  };

  return { ref, p, active, jumpTo, totalLabel: String(count).padStart(2, '0') };
}

function SequenceProgress({ steps, progress, active, jumpTo, label }: {
  steps: { key: string; num: string; label: string }[];
  progress: MotionValue<number>; active: number; jumpTo: (i: number) => void; label: string;
}) {
  const railScale = useTransform(progress, [0, 1], [0.06, 1]);
  return (
    <div className="st-seq-progress">
      <div className="st-seq-progress-track" aria-hidden="true">
        <motion.div className="st-seq-progress-fill" style={{ scaleX: railScale }} />
      </div>
      <div className="st-seq-progress-steps" role="tablist" aria-label={label}
        style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((s, i) => (
          <button key={s.key} type="button" role="tab" aria-selected={active === i}
            className={active === i ? 'active' : ''} onClick={() => jumpTo(i)}>
            <strong>{s.num}</strong><span>{s.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function useChapterMotion(progress: MotionValue<number>, index: number, count: number) {
  const center = centersFor(count)[index];
  const opacity = useTransform(progress, v => chapterWeight(v, index, count));
  // Percentage-based motion scales with the element instead of colliding with
  // fixed-height copy containers on narrow viewports.
  const y = useTransform(progress, v => `${((1 - chapterWeight(v, index, count)) * (v < center ? 3 : -3)).toFixed(2)}%`);
  const scale = useTransform(progress, v => 1.08 - 0.08 * chapterWeight(v, index, count));
  return { opacity, y, scale };
}

function StoryShot({ chapter, progress, index, count, insetX, insetRotate }: {
  chapter: StoryChapter; progress: MotionValue<number>; index: number; count: number;
  insetX: MotionValue<string>; insetRotate: MotionValue<number>;
}) {
  const { opacity, y, scale } = useChapterMotion(progress, index, count);
  return (
    <motion.div className="st-story-shot" style={{ opacity }}>
      <motion.div className="st-story-shot-img" style={{ scale, y }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <ProductImage src={chapter.img} alt={chapter.title} loading={index === 0 ? 'eager' : 'lazy'} />
      </motion.div>
      {chapter.inset && (
        <motion.div className="st-story-inset" style={{ x: insetX, rotate: insetRotate }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <ProductImage src={chapter.inset} alt={chapter.insetLabel} loading="lazy" />
          {chapter.insetLabel && <span>{chapter.insetLabel}</span>}
        </motion.div>
      )}
    </motion.div>
  );
}

function StoryCopy({ chapter, progress, index, count, active, totalLabel, ctaLabel, ctaLink, onCta }: {
  chapter: StoryChapter; progress: MotionValue<number>; index: number; count: number;
  active: boolean; totalLabel: string; ctaLabel: string; ctaLink: string;
  onCta: (e: React.MouseEvent) => void;
}) {
  const { opacity, y } = useChapterMotion(progress, index, count);
  return (
    <motion.div
      className="st-story-copy"
      style={{ opacity, y, visibility: active ? 'visible' : 'hidden', pointerEvents: active ? 'auto' : 'none' }}
      aria-hidden={!active}
    >
      <p className="eyebrow" style={{ color: 'var(--accent)' }}>{chapter.num} / {totalLabel} · {chapter.eyebrow}</p>
      <h2>{chapter.title}</h2>
      <p>{chapter.text}</p>
      {chapter.detail && <div className="st-story-detail"><Icon name="check" size={15} /> {chapter.detail}</div>}
      {ctaLabel && <a href={ctaLink} onClick={onCta} tabIndex={active ? 0 : -1} className="btn btn-blush">{ctaLabel} <Icon name="arrow" size={17} /></a>}
    </motion.div>
  );
}

function ShowcaseShot({ item, progress, index, count }: {
  item: ShowcaseItem; progress: MotionValue<number>; index: number; count: number;
}) {
  const { opacity, y, scale } = useChapterMotion(progress, index, count);
  return (
    <motion.div className="st-showcase-shot" style={{ opacity }}>
      <motion.div className="st-showcase-shot-img" style={{ scale, y }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <ProductImage src={item.img} alt={item.name} loading={index === 0 ? 'eager' : 'lazy'} />
      </motion.div>
    </motion.div>
  );
}

function ShowcaseCopy({ item, progress, index, count, active, totalLabel, gate }: {
  item: ShowcaseItem; progress: MotionValue<number>; index: number; count: number;
  active: boolean; totalLabel: string; gate: Gate;
}) {
  const { opacity, y } = useChapterMotion(progress, index, count);
  return (
    <motion.div
      className="st-showcase-copy"
      style={{ opacity, y, visibility: active ? 'visible' : 'hidden', pointerEvents: active ? 'auto' : 'none' }}
      aria-hidden={!active}
    >
      <span className="st-showcase-index">0{index + 1} / {totalLabel}</span>
      <h3>{item.name}</h3>
      <p className="muted">{item.desc}</p>
      <div className="ff-bottom"><strong>{formatINR(item.price)}</strong>
        <button type="button" tabIndex={active ? 0 : -1} className="btn btn-primary" onClick={() => gate(item.slug ? `/product/${item.slug}` : '/shop')}>
          Shop this piece <Icon name="arrow" size={17} />
        </button>
      </div>
    </motion.div>
  );
}

function EditableHeading({ group, className }: { group: HeadingGroup; className?: string }) {
  return (
    <>
      {group.eyebrow && <p className="eyebrow">{group.eyebrow}</p>}
      <h2 className={className}>
        {group.headingBefore}{' '}
        {group.headingAccent && <span className="editorial" style={{ color: 'rgb(var(--brand-700))' }}>{group.headingAccent}</span>}
        {group.headingAfter && <> {group.headingAfter}</>}
      </h2>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* 1. HERO — layered, scroll-linked parallax                                   */
/* -------------------------------------------------------------------------- */
export function HeroVisualLayers() {
  const { home } = useSiteContent();
  const hero = home.hero;
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const compact = useCompactViewport();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const p = useSpring(scrollYProgress, spring);
  const amp = compact ? 0.35 : 1;

  const blobY = useTransform(p, [0, 1], [0, 140 * amp]);
  const blobScale = useTransform(p, [0, 1], [1, 1.18]);
  const blobRotate = useTransform(p, [0, 1], [0, 12]);
  const photoY = useTransform(p, [0, 1], [0, -80 * amp]);
  const photoScale = useTransform(p, [0, 1], [1, 1.08]);
  const cardY = useTransform(p, [0, 1], [0, -165 * amp]);
  const cardRotate = useTransform(p, [0, 1], [0, -6]);
  const stickerY = useTransform(p, [0, 1], [0, -125 * amp]);
  const stickerRotate = useTransform(p, [0, 1], [0, 14]);
  const washOpacity = useTransform(p, [0, 1], [0, 0.5]);
  const stickerLines = hero.stickerText.split('\n');
  const insetHref = safeInsetHref(hero.insetLink);

  const layers = (motionWrap: boolean) => {
    const photo = (
      // eslint-disable-next-line @next/next/no-img-element
      <ProductImage src={hero.image} alt={hero.imageAlt} fetchPriority="high" />
    );
    const inset = hero.insetImage ? (
      // eslint-disable-next-line @next/next/no-img-element
      <ProductImage src={hero.insetImage} alt={hero.insetAlt} />
    ) : null;
    const sticker = (
      <div className="hero-sticker" aria-hidden="true">
        <Icon name="heart" size={18} fill />
        <span>{stickerLines.map((line, i) => <span key={i} style={{ display: 'block' }}>{line}</span>)}</span>
      </div>
    );
    if (!motionWrap) {
      return (
        <div className="hero-visual" ref={ref}>
          <div className="hero-blob" aria-hidden="true" />
          <div className="hero-photo">{photo}</div>
          <a className="hero-float-card" href={insetHref} aria-label={hero.insetTitle ? `${hero.insetTitle}: ${hero.insetMeta}` : 'Explore featured product'}>
            {inset}
            <div>
              {hero.insetBadge && <span className="badge badge-blush">{hero.insetBadge}</span>}
              <strong>{hero.insetTitle}</strong>
              <small>{hero.insetMeta}</small>
            </div>
          </a>
          {sticker}
        </div>
      );
    }
    return (
      <motion.div className="hero-visual" ref={ref}>
        <motion.div className="hero-layer-wash" style={{ opacity: washOpacity }} aria-hidden="true" />
        <motion.div className="hero-blob" aria-hidden="true" style={{ y: blobY, scale: blobScale, rotate: blobRotate }} />
        <motion.div className="hero-photo" style={{ y: photoY, scale: photoScale }}>{photo}</motion.div>
        <motion.a className="hero-float-card" href={insetHref} aria-label={hero.insetTitle ? `${hero.insetTitle}: ${hero.insetMeta}` : 'Explore featured product'} style={{ y: cardY, rotate: cardRotate }}>
          {inset}
          <div>
            {hero.insetBadge && <span className="badge badge-blush">{hero.insetBadge}</span>}
            <strong>{hero.insetTitle}</strong>
            <small>{hero.insetMeta}</small>
          </div>
        </motion.a>
        <motion.div className="hero-sticker" aria-hidden="true" style={{ y: stickerY, rotate: stickerRotate }}>
          <Icon name="heart" size={18} fill />
          <span>{stickerLines.map((line, i) => <span key={i} style={{ display: 'block' }}>{line}</span>)}</span>
        </motion.div>
      </motion.div>
    );
  };

  return reduced ? layers(false) : layers(true);
}

/* -------------------------------------------------------------------------- */
/* 2. BRAND STORY — one prominent sticky, scroll-driven narrative              */
/* -------------------------------------------------------------------------- */
export function BrandStory({ gate }: { gate: Gate }) {
  const { home } = useSiteContent();
  const chapters = home.brandStory.chapters.length ? home.brandStory.chapters : DEFAULT_HOME_CONTENT.brandStory.chapters;
  const ctaLink = home.brandStory.ctaLink || '/shop';
  const count = chapters.length;
  const reduced = useReducedMotion();
  const { ref, p, active, jumpTo, totalLabel } = usePinnedChapterSequence(count);

  const glowY = useTransform(p, [0, 1], [-110, 140]);
  const glowScale = useTransform(p, [0, 1], [0.85, 1.35]);
  const numeralY = useTransform(p, [0, 1], [60, -60]);
  const numeralOpacity = useTransform(p, [0, 0.15, 0.85, 1], [0.2, 0.42, 0.42, 0.2]);
  const insetX = useTransform(p, [0, 1], ['22%', '-22%']);
  const insetRotate = useTransform(p, [0, 1], [-4, 4]);

  const cta = (e: React.MouseEvent) => {
    e.preventDefault();
    gate(ctaLink);
  };

  if (reduced) {
    return (
      <section className="st-story-static" id="campaign" aria-label="Our story">
        <div className="wrap">
          <p className="eyebrow" style={{ color: 'var(--accent)' }}>ShishuVan · Our Story</p>
          <h2 style={{ color: '#fff', fontSize: 'clamp(2rem, 4vw, 3.2rem)', marginBottom: 36 }}>{home.brandStory.staticHeading}</h2>
          <div className="st-story-static-grid" style={{ '--static-cols': Math.min(count, 3) } as React.CSSProperties}>
            {chapters.map((c: StoryChapter) => (
              <article key={c.num} className="st-story-static-card">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <ProductImage src={c.img} alt={c.title} loading="lazy" />
                <div>
                  <p className="eyebrow" style={{ color: 'var(--accent)' }}>{c.eyebrow}</p>
                  <h3>{c.title}</h3>
                  <p>{c.text}</p>
                  {c.detail && <small>{c.detail}</small>}
                </div>
              </article>
            ))}
          </div>
          {home.brandStory.ctaLabel && (
            <button type="button" className="btn btn-blush" style={{ marginTop: 32 }} onClick={() => gate(ctaLink)}>
              {home.brandStory.ctaLabel} <Icon name="arrow" size={17} />
            </button>
          )}
        </div>
      </section>
    );
  }

  return (
    <section className="st-story" ref={ref} id="campaign" aria-label="Our story, told as you scroll"
      style={{ height: `${(count + 1) * 100}svh` }}>
      <div className="st-story-sticky">
        <div className="st-story-bg" aria-hidden="true">
          <motion.div className="st-story-glow" style={{ y: glowY, scale: glowScale }} />
          <motion.div className="st-story-numeral" style={{ y: numeralY, opacity: numeralOpacity }}>
            {chapters[active]?.num}
          </motion.div>
        </div>

        <div className="wrap st-story-grid">
          <div className="st-story-stage">
            {chapters.map((c: StoryChapter, i: number) => (
              <StoryShot key={c.num} chapter={c} progress={p} index={i} count={count}
                insetX={insetX} insetRotate={insetRotate} />
            ))}
            <div className="st-story-stage-label"><Icon name="sparkle" size={15} /> ShishuVan Editorial</div>
          </div>

          <div className="st-story-right">
            <div className="st-story-copy-wrap">
              {chapters.map((c: StoryChapter, i: number) => (
                <StoryCopy key={c.num} chapter={c} progress={p} index={i} count={count}
                  active={active === i} totalLabel={totalLabel}
                  ctaLabel={home.brandStory.ctaLabel} ctaLink={ctaLink} onCta={cta} />
              ))}
            </div>

            <SequenceProgress label="Story chapters" active={active} jumpTo={jumpTo} progress={p}
              steps={chapters.map((c: StoryChapter) => ({
                key: c.num, num: c.num, label: c.eyebrow.split('·')[0].trim(),
              }))} />
          </div>
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. PRODUCT SHOWCASE — scroll-driven imagery, text & background evolution    */
/* -------------------------------------------------------------------------- */
export function ProductShowcase({ gate }: { gate: Gate }) {
  const { home } = useSiteContent();
  const heading = home.showcase;
  const showcaseItems: ShowcaseItem[] = heading.items.length ? heading.items : DEFAULT_HOME_CONTENT.showcase.items;
  const count = showcaseItems.length;
  const reduced = useReducedMotion();
  const { ref, p, active, jumpTo, totalLabel } = usePinnedChapterSequence(count);

  const bgColors = ['#EFE7FF', '#FFE8EE', '#E5F5EC', '#EAF2FF', '#FFF5E6', '#F1EAFF'];
  const bg = useTransform(p, v => bgColors[activeChapter(v, count)] || bgColors[0]);
  const ringX = useTransform(p, [0, 1], ['-18%', '18%']);
  const ringY = useTransform(p, [0, 1], ['8%', '-12%']);
  const bigNumY = useTransform(p, [0, 1], ['8%', '-8%']);

  if (reduced) {
    return (
      <section className="st-showcase-static" aria-label="Featured pieces">
        <div className="wrap">
          <EditableHeading group={heading} />
          <div className="st-showcase-static-grid" style={{ '--static-cols': Math.min(count, 3) } as React.CSSProperties}>
            {showcaseItems.map((it, i) => (
              <article key={i} className="card st-showcase-static-card">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <ProductImage src={it.img} alt={it.name} loading="lazy" />
                <div>
                  {it.age && <span className="badge badge-brand">{it.age}</span>}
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
    <motion.section className="st-showcase" ref={ref} style={{ backgroundColor: bg, height: `${(count + 1) * 100}svh` }}
      aria-label="Featured pieces">
      <div className="st-showcase-sticky">
        <div className="st-showcase-bg" aria-hidden="true">
          <motion.div className="st-showcase-ring" style={{ x: ringX, y: ringY }} />
          <motion.div className="st-showcase-num" style={{ y: bigNumY }}>
            {(showcaseItems[active]?.name || '').split(' ')[0].toUpperCase()}
          </motion.div>
        </div>

        <div className="wrap st-showcase-inner">
          <div className="st-showcase-head">
            <EditableHeading group={heading} />
            {heading.description && <p className="muted">{heading.description}</p>}
          </div>

          <div className="st-showcase-grid">
            <div className="st-showcase-visual">
              <div className="st-showcase-frame">
                {showcaseItems.map((it, i) => (
                  <ShowcaseShot key={i} item={it} progress={p} index={i} count={count} />
                ))}
                {showcaseItems[active]?.age && (
                  <div className="st-showcase-badge"><Icon name="sparkle" size={15} /> {showcaseItems[active].age}</div>
                )}
              </div>
            </div>

            <div className="st-showcase-right">
              <div className="st-showcase-copy-wrap">
                {showcaseItems.map((it, i) => (
                  <ShowcaseCopy key={i} item={it} progress={p} index={i} count={count}
                    active={active === i} totalLabel={totalLabel} gate={gate} />
                ))}
              </div>

              <SequenceProgress label="Featured pieces" active={active} jumpTo={jumpTo} progress={p}
                steps={showcaseItems.map((it, i) => ({
                  key: String(i), num: String(i + 1).padStart(2, '0'), label: it.name.split(' ')[0],
                }))} />
            </div>
          </div>
        </div>
      </div>
    </motion.section>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. CLOSING — scroll-driven visual transition into the final shopping CTA    */
/* -------------------------------------------------------------------------- */
export function ClosingTransition({ gate }: { gate: Gate }) {
  const { home } = useSiteContent();
  const c = home.closing;
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const p = useSpring(scrollYProgress, spring);

  const panelBg = useTransform(p, [0, 0.45, 1], ['#F8F5FF', '#EDE6FF', '#F1EAFF']);
  const panelScale = useTransform(p, [0, 0.5, 1], [0.9, 1, 1]);
  const panelRadius = useTransform(p, [0, 0.5, 1], [64, 28, 20]);
  const imgY = useTransform(p, [0, 1], ['-6%', '6%']);
  const imgScale = useTransform(p, [0, 1], [1.16, 1]);
  const copyY = useTransform(p, [0, 1], ['8%', '-5%']);
  const ctaOpacity = useTransform(p, [0.35, 0.62], [0, 1]);
  const ctaPointer = useTransform(p, v => (v > 0.42 ? 'auto' : 'none'));
  const noteY = useTransform(p, [0, 1], ['10%', '-10%']);

  const actions = (staticBtn = false) => (
    <div className={staticBtn ? undefined : 'st-close-actions'}
      style={staticBtn ? { display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 28 } : undefined}>
      {c.primaryCta.label && (
        <button type="button" className="btn btn-blush btn-lg" onClick={() => gate(c.primaryCta.link || '/shop')}>
          {c.primaryCta.label} <Icon name="arrow" size={18} />
        </button>
      )}
      {c.secondaryCta.label && (
        <a className="btn btn-outline btn-lg" style={{ color: 'rgb(var(--brand-700))', borderColor: 'rgb(var(--brand-400))', backgroundColor: 'rgb(255 255 255 / .78)' }} href={c.secondaryCta.link || '#campaign'}>
          {c.secondaryCta.label} <Icon name="chevron" size={17} />
        </a>
      )}
    </div>
  );

  if (reduced) {
    return (
      <section className="st-close-static">
        <div className="wrap st-close-static-grid">
          <div className="st-close-static-img">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <ProductImage src={c.image} alt={c.imageAlt} loading="lazy" />
            {c.note && <span className="editorial">{c.note}</span>}
          </div>
          <div>
            {c.eyebrow && <p className="eyebrow" style={{ color: 'rgb(var(--brand-700))' }}>{c.eyebrow}</p>}
            <h2>{c.headingBefore}{' '}<span className="editorial" style={{ color: 'rgb(var(--brand-700))' }}>{c.headingAccent}</span>{c.headingAfter && <> {c.headingAfter}</>}</h2>
            <p>{c.copy}</p>
            {actions(true)}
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
              <ProductImage src={c.image} alt={c.imageAlt} loading="lazy" />
            </motion.div>
            {c.note && <motion.div className="st-close-note" style={{ y: noteY }}><span className="editorial">{c.note}</span></motion.div>}
          </div>
          <motion.div className="st-close-copy" style={{ y: copyY }}>
            {c.eyebrow && <p className="eyebrow" style={{ color: 'rgb(var(--brand-700))' }}>{c.eyebrow}</p>}
            <h2>{c.headingBefore}{' '}<span className="editorial" style={{ color: 'rgb(var(--brand-700))' }}>{c.headingAccent}</span>{c.headingAfter && <> {c.headingAfter}</>}</h2>
            <p>{c.copy}</p>
            <motion.div style={{ opacity: ctaOpacity, pointerEvents: ctaPointer }}>
              {actions()}
            </motion.div>
          </motion.div>
        </div>
      </motion.div>
    </motion.section>
  );
}
