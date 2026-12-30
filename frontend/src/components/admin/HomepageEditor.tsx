'use client';

import Link from 'next/link';
import { useCallback, useEffect, useId, useState } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { Icon } from '@/components/ui';
import { api, uploadFile } from '@/lib/api';
import { DEFAULT_HOME_CONTENT, useSiteContent, type CategoryItem, type HeadingGroup, type HomeContent, type ValueItem } from '@/lib/siteContent';

type SectionKey = keyof HomeContent;

const SECTIONS: { key: SectionKey; label: string }[] = [
  { key: 'hero', label: 'Hero' },
  { key: 'marquee', label: 'Marquee' },
  { key: 'stages', label: 'Age stages' },
  { key: 'categories', label: 'Categories' },
  { key: 'highlights', label: 'Highlights' },
  { key: 'showcase', label: 'Showcase' },
  { key: 'featured', label: 'Featured' },
  { key: 'brandStory', label: 'Brand story' },
  { key: 'values', label: 'Values' },
  { key: 'testimonials', label: 'Testimonials' },
  { key: 'faqs', label: 'FAQs' },
  { key: 'closing', label: 'Closing CTA' },
  { key: 'newsletter', label: 'Newsletter' },
  { key: 'siteLinks', label: 'Links & bar' },
];

function isRelativePath(v: string) {
  return v.startsWith('/') && !v.startsWith('//') && !v.includes('..') && !v.includes('\\');
}
function isHttps(v: string) {
  try { const u = new URL(v); return u.protocol === 'https:' && !!u.hostname && !u.username && !u.password; }
  catch { return false; }
}
function isSvgImage(v: string) {
  try { return /\.svg$/i.test(new URL(v, 'https://local.invalid').pathname); }
  catch { return false; }
}
function isValidImage(v: string, disallowSvg = false) {
  return (v === '' || isRelativePath(v) || isHttps(v)) && (!disallowSvg || !isSvgImage(v));
}
function isValidLink(v: string) {
  return v === '' || isRelativePath(v) || /^#[a-zA-Z0-9_-]+$/.test(v) || isHttps(v);
}

function TextField({ label, value, onChange, multiline, hint, type = 'text' }: {
  label: string; value: string; onChange: (v: string) => void; multiline?: boolean; hint?: string; type?: string;
}) {
  const id = useId();
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      {multiline
        ? <textarea id={id} className="textarea" value={value || ''} onChange={e => onChange(e.target.value)} />
        : <input id={id} className="input" type={type} value={value || ''} onChange={e => onChange(e.target.value)} />}
      {hint && <small className="subtle" style={{ display: 'block', marginTop: 4 }}>{hint}</small>}
    </div>
  );
}

function LinkField({ label, value, onChange, hint }: {
  label: string; value: string; onChange: (v: string) => void; hint?: string;
}) {
  const id = useId();
  const invalid = !isValidLink(value || '');
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      <input id={id} className="input" style={invalid ? { borderColor: '#dc2626' } : undefined}
        value={value || ''} onChange={e => onChange(e.target.value)}
        placeholder="/shop, #growing or https://..." />
      {invalid ? <small style={{ color: '#dc2626' }}>Use a site-relative path, #anchor, or https:// URL.</small>
        : hint && <small className="subtle" style={{ display: 'block', marginTop: 4 }}>{hint}</small>}
    </div>
  );
}

function ImageField({ label, value, onChange, hint, onError, disallowSvg = false }: {
  label: string; value: string; onChange: (v: string) => void; hint?: string; onError: (msg: string) => void; disallowSvg?: boolean;
}) {
  const [uploading, setUploading] = useState(false);
  const invalid = !isValidImage(value || '', disallowSvg);
  const upload = async (file: File | null) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'].includes(file.type)) {
      onError('Choose a JPG, PNG, WebP, GIF or AVIF image. SVG files are not accepted.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      onError('Image must be 8 MB or smaller.');
      return;
    }
    setUploading(true); onError('');
    try {
      const res = await uploadFile('/admin/uploads/image', file);
      onChange(res.path || res.url);
    } catch (e: any) { onError(e.message || 'Upload failed'); }
    finally { setUploading(false); }
  };
  const id = useId();
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        <input id={id} className="input" style={{ flex: 1, minWidth: 220, borderColor: invalid ? '#dc2626' : undefined }}
          value={value || ''} onChange={e => onChange(e.target.value)} placeholder="/images/... or https://..." />
        <label className="admin-upload">
          {uploading ? 'Uploading…' : 'Upload image'}
          <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" disabled={uploading} onChange={e => { upload(e.target.files?.[0] || null); e.currentTarget.value = ''; }} />
        </label>
      </div>
      {invalid ? <small style={{ color: '#dc2626' }}>{disallowSvg ? 'Use a site-relative path or https:// raster image URL. SVG logos are not accepted.' : 'Use a site-relative path or an https:// image URL.'}</small>
        : hint && <small className="subtle" style={{ display: 'block', marginTop: 4 }}>{hint}</small>}
      {value && isValidImage(value, disallowSvg) && (
        <div className="image-field-preview">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={value} alt={`${label} preview`} className="preview-thumb" />
          <button type="button" className="btn btn-outline btn-sm" onClick={() => onChange('')}>Remove image</button>
        </div>
      )}
    </div>
  );
}

function HeadingFields({ group, change }: { group: HeadingGroup; change: (patch: Partial<HeadingGroup>) => void }) {
  return (
    <div className="form-grid cols-2">
      <TextField label="Eyebrow" value={group.eyebrow} onChange={eyebrow => change({ eyebrow })} />
      <div />
      <TextField label="Heading (before)" value={group.headingBefore} onChange={headingBefore => change({ headingBefore })} />
      <TextField label="Heading (accent / italic)" value={group.headingAccent} onChange={headingAccent => change({ headingAccent })} />
      <TextField label="Heading (after)" value={group.headingAfter} onChange={headingAfter => change({ headingAfter })} />
    </div>
  );
}

function CtaFields({ label, cta, change }: {
  label: string; cta: { label: string; link: string }; change: (v: { label: string; link: string }) => void;
}) {
  return (
    <div className="form-grid cols-2">
      <TextField label={`${label} · text`} value={cta.label} onChange={text => change({ ...cta, label: text })} />
      <LinkField label={`${label} · link`} value={cta.link} onChange={link => change({ ...cta, link })} />
    </div>
  );
}

function ArrayEditor<T>({ items, onChange, create, render, label, max }: {
  items: T[];
  onChange: (v: T[]) => void;
  create: () => T;
  render: (item: T, patch: (p: Partial<T>) => void, index: number) => React.ReactNode;
  label: string;
  max: number;
}) {
  const move = (i: number, dir: number) => {
    const j = i + dir;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  return (
    <div className="admin-stack" style={{ gap: 14 }}>
      {items.map((item, i) => (
        <div key={i} className="panel" style={{ background: 'rgb(var(--brand-50) / .5)' }}>
          <div className="panel-head" style={{ paddingBottom: 10 }}>
            <div><p className="eyebrow">Entry {String(i + 1).padStart(2, '0')}</p></div>
            <div className="inline-actions">
              <button type="button" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${label} up`}>↑</button>
              <button type="button" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${label} down`}>↓</button>
              <button type="button" className="danger" disabled={items.length <= 1} onClick={() => onChange(items.filter((_, j) => j !== i))}>Remove</button>
            </div>
          </div>
          {render(item, p => onChange(items.map((x, j) => j === i
            ? (x && typeof x === 'object' ? { ...(x as any), ...(p as any) } : (p as any))
            : x)), i)}
        </div>
      ))}
      <button type="button" className="btn btn-outline btn-sm" disabled={items.length >= max} onClick={() => onChange([...items, create()])}>
        <Icon name="plus" size={15} /> Add {label}
      </button>
    </div>
  );
}

function AdminHomeEditor({ embedded = false }: { embedded?: boolean }) {
  const { refresh } = useSiteContent();
  const [draft, setDraft] = useState<HomeContent>(DEFAULT_HOME_CONTENT);
  const [revision, setRevision] = useState(0);
  const [section, setSection] = useState<SectionKey>('hero');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await api('/admin/home-content');
      setDraft({ ...DEFAULT_HOME_CONTENT, ...(data.content || {}) });
      setRevision(data.revision ?? 0);
    } catch (e: any) { setErr(e.message || 'Failed to load homepage content'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const update = <K extends SectionKey>(key: K, value: HomeContent[K]) => setDraft(d => ({ ...d, [key]: value }));

  const validate = (): string => {
    const links: string[] = [];
    const collect = (obj: any) => {
      if (!obj || typeof obj !== 'object') return;
      if (Array.isArray(obj)) { obj.forEach(collect); return; }
      for (const [k, v] of Object.entries(obj)) {
        if (typeof v === 'string') {
          if (k === 'link' || k === 'ctaLink' || k === 'insetLink' || k === 'whatsappUrl' || k === 'instagramUrl' || k === 'facebookUrl') {
            if (k === 'whatsappUrl' || k === 'instagramUrl' || k === 'facebookUrl') {
              if (v && !isHttps(v)) links.push(`${k}: must be https://`);
            } else if (!isValidLink(v)) links.push(`${k}: "${v}" is not a safe link`);
          }
          // Only URL-valued image fields; alt text (imageAlt/insetAlt) is plain copy.
          if ((k === 'image' || k === 'insetImage' || k === 'img' || k === 'inset' || k === 'avatarUrl' || k === 'logoUrl') && v) {
            if (!isValidImage(v, k === 'logoUrl')) links.push(`${k}: must be a site path or https:// image URL${k === 'logoUrl' ? ' (SVG logos are not accepted)' : ''}`);
          }
        } else collect(v);
      }
    };
    collect(draft);
    return links[0] || '';
  };

  const save = async () => {
    const problem = validate();
    if (problem) { setErr(problem); setMsg(''); return; }
    setErr(''); setMsg(''); setSaving(true);
    try {
      const data = await api('/admin/home-content', { method: 'PUT', json: { content: draft, revision } });
      setDraft({ ...DEFAULT_HOME_CONTENT, ...data.content });
      setRevision(data.revision);
      setMsg('Homepage content saved. Your changes are live.');
      await refresh();
    } catch (e: any) {
      setErr(e.status === 409
        ? 'This page was updated in another tab. Reloaded the latest version — review and save again.'
        : (e.message || 'Save failed'));
      if (e.status === 409) await load(true);
    } finally { setSaving(false); }
  };

  const reset = async () => {
    if (!confirm('Reset the entire homepage to original default content?')) return;
    setErr(''); setMsg(''); setSaving(true);
    try {
      const data = await api('/admin/home-content/reset', { method: 'POST' });
      setDraft({ ...DEFAULT_HOME_CONTENT, ...data.content });
      setRevision(data.revision);
      setMsg('Homepage reset to defaults.');
      await refresh();
    } catch (e: any) { setErr(e.message || 'Reset failed'); }
    finally { setSaving(false); }
  };

  const s = draft;
  const patchSection = <K extends SectionKey>(k: K, p: Partial<HomeContent[K]>) => update(k, { ...s[k], ...p } as HomeContent[K]);

  const renderSection = () => {
    switch (section) {
      case 'hero': return (
        <div className="form-grid cols-2">
          <TextField label="Pill" value={s.hero.pill} onChange={pill => patchSection('hero', { pill })} />
          <div />
          <TextField label="Headline (line 1)" value={s.hero.titleBefore} onChange={titleBefore => patchSection('hero', { titleBefore })} />
          <TextField label="Headline (italic accent)" value={s.hero.titleAccent} onChange={titleAccent => patchSection('hero', { titleAccent })} />
          <div className="span-2"><TextField label="Subtitle" multiline value={s.hero.subtitle} onChange={subtitle => patchSection('hero', { subtitle })} /></div>
          <CtaFields label="Primary CTA" cta={s.hero.primaryCta} change={primaryCta => patchSection('hero', { primaryCta })} />
          <CtaFields label="Secondary CTA" cta={s.hero.secondaryCta} change={secondaryCta => patchSection('hero', { secondaryCta })} />
          <div className="span-2">
            <label className="label">Trust badges</label>
            <ArrayEditor items={s.hero.trust} max={6} label="badge"
              create={() => ({ value: 'New', label: 'Trust point' })}
              onChange={trust => patchSection('hero', { trust })}
              render={(it, p) => <div className="form-grid cols-2">
                <TextField label="Value" value={it.value} onChange={value => p({ value })} />
                <TextField label="Label" value={it.label} onChange={label => p({ label })} />
              </div>} />
          </div>
          <ImageField label="Hero image" value={s.hero.image} onChange={image => patchSection('hero', { image })} onError={setErr} />
          <TextField label="Hero image alt text" value={s.hero.imageAlt} onChange={imageAlt => patchSection('hero', { imageAlt })} />
          <ImageField label="Floating inset image" value={s.hero.insetImage} onChange={insetImage => patchSection('hero', { insetImage })} onError={setErr} />
          <TextField label="Inset alt text" value={s.hero.insetAlt} onChange={insetAlt => patchSection('hero', { insetAlt })} />
          <TextField label="Inset badge" value={s.hero.insetBadge} onChange={insetBadge => patchSection('hero', { insetBadge })} />
          <TextField label="Inset title" value={s.hero.insetTitle} onChange={insetTitle => patchSection('hero', { insetTitle })} />
          <TextField label="Inset meta" value={s.hero.insetMeta} onChange={insetMeta => patchSection('hero', { insetMeta })} />
          <LinkField label="Inset link" value={s.hero.insetLink} onChange={insetLink => patchSection('hero', { insetLink })} />
          <TextField label="Sticker text (one line per row)" multiline value={s.hero.stickerText} onChange={stickerText => patchSection('hero', { stickerText })} />
        </div>
      );
      case 'marquee': return (
        <ArrayEditor items={s.marquee} max={20} label="phrase"
          create={() => 'New promise'}
          onChange={marquee => update('marquee', marquee)}
          render={(item, p) => <TextField label="Phrase" value={item} onChange={v => p(v as any)} />} />
      );
      case 'stages': return (
        <div className="admin-stack">
          <HeadingFields group={s.stages} change={p => patchSection('stages', p)} />
          <TextField label="Description" multiline value={s.stages.description} onChange={description => patchSection('stages', { description })} />
          <TextField label="CTA label" value={s.stages.ctaLabel} onChange={ctaLabel => patchSection('stages', { ctaLabel })} />
          <LinkField label="CTA link" value={s.stages.ctaLink} onChange={ctaLink => patchSection('stages', { ctaLink })} />
          <ArrayEditor items={s.stages.items} max={8} label="age stage"
            create={() => ({ name: 'New stage', range: '0–3 months', sizes: '0–3M', ageParam: '0-3 months', quote: 'A new chapter…', text: 'Describe the edit.', img: '/images/ref/stage-0.webp', tint: '#FFF0F4' })}
            onChange={items => patchSection('stages', { items })}
            render={(it, p) => <div className="form-grid cols-2">
              <TextField label="Name" value={it.name} onChange={name => p({ name })} />
              <TextField label="Range" value={it.range} onChange={range => p({ range })} />
              <TextField label="Sizes" value={it.sizes} onChange={sizes => p({ sizes })} />
              <TextField label="Shop age filter value" value={it.ageParam} onChange={ageParam => p({ ageParam })} hint="Must match a catalog age variant label" />
              <TextField label="Quote" value={it.quote} onChange={quote => p({ quote })} />
              <TextField label="Background tint (hex)" value={it.tint} onChange={tint => p({ tint })} />
              <div className="span-2"><TextField label="Description" multiline value={it.text} onChange={text => p({ text })} /></div>
              <ImageField label="Stage image" value={it.img} onChange={img => p({ img })} onError={setErr} />
            </div>} />
        </div>
      );
      case 'categories': return (
        <div className="admin-stack">
          <HeadingFields group={s.categories} change={p => patchSection('categories', p)} />
          <TextField label="CTA label" value={s.categories.ctaLabel} onChange={ctaLabel => patchSection('categories', { ctaLabel })} />
          <LinkField label="CTA link" value={s.categories.ctaLink} onChange={ctaLink => patchSection('categories', { ctaLink })} />
          <ArrayEditor items={s.categories.items} max={8} label="tile"
            create={(): CategoryItem => ({ name: 'New category', slug: 'baby-clothing', desc: 'Short description', img: '/images/ref/col-newborn.webp', tone: 'lilac', size: 'small' })}
            onChange={items => patchSection('categories', { items })}
            render={(it, p) => <div className="form-grid cols-2">
              <TextField label="Name" value={it.name} onChange={name => p({ name })} />
              <TextField label="Category slug" value={it.slug} onChange={slug => p({ slug })} />
              <div className="span-2"><TextField label="Description" value={it.desc} onChange={desc => p({ desc })} /></div>
              <ImageField label="Tile image" value={it.img} onChange={img => p({ img })} onError={setErr} />
              <div>
                <label className="label">Tone</label>
                <select className="select" value={it.tone} onChange={e => p({ tone: e.target.value as any })}>
                  <option value="lilac">Lilac</option><option value="blush">Blush</option><option value="milk">Milk</option>
                </select>
              </div>
              <div>
                <label className="label">Size</label>
                <select className="select" value={it.size} onChange={e => p({ size: e.target.value as any })}>
                  <option value="big">Big</option><option value="small">Small</option><option value="wide">Wide</option>
                </select>
              </div>
            </div>} />
        </div>
      );
      case 'highlights': return <HeadingFields group={s.highlights} change={p => patchSection('highlights', p)} />;
      case 'showcase': return (
        <div className="admin-stack">
          <HeadingFields group={s.showcase} change={p => patchSection('showcase', p)} />
          <TextField label="Description" multiline value={s.showcase.description} onChange={description => patchSection('showcase', { description })} />
          <ArrayEditor items={s.showcase.items} max={6} label="showcase piece"
            create={() => ({ name: 'New piece', desc: 'Short description', age: '0–3M', price: 1490, img: '/images/ref/prod-muslin.webp', slug: '' })}
            onChange={items => patchSection('showcase', { items })}
            render={(it, p) => <div className="form-grid cols-2">
              <TextField label="Name" value={it.name} onChange={name => p({ name })} />
              <TextField label="Age badge" value={it.age} onChange={age => p({ age })} />
              <div className="span-2"><TextField label="Description" value={it.desc} onChange={desc => p({ desc })} /></div>
              <TextField label="Display price (INR)" type="number" value={String(it.price)} onChange={v => p({ price: Number(v) || 0 })} />
              <TextField label="Product slug (optional)" value={it.slug} onChange={slug => p({ slug })} hint="Leave blank to link to /shop" />
              <ImageField label="Image" value={it.img} onChange={img => p({ img })} onError={setErr} />
            </div>} />
        </div>
      );
      case 'featured': return (
        <div className="admin-stack">
          <HeadingFields group={s.featured} change={p => patchSection('featured', p)} />
          <TextField label="Description" multiline value={s.featured.description} onChange={description => patchSection('featured', { description })} />
          <TextField label="CTA label" value={s.featured.ctaLabel} onChange={ctaLabel => patchSection('featured', { ctaLabel })} />
          <LinkField label="CTA link" value={s.featured.ctaLink} onChange={ctaLink => patchSection('featured', { ctaLink })} />
          <p className="muted">Which products appear here is managed under <Link href="/admin/cms">Content (CMS) → Top featured products</Link>. If none are selected, catalog products are shown.</p>
        </div>
      );
      case 'brandStory': return (
        <div className="admin-stack">
          <TextField label="Reduced-motion heading" value={s.brandStory.staticHeading} onChange={staticHeading => patchSection('brandStory', { staticHeading })} />
          <div className="form-grid cols-2">
            <TextField label="CTA label" value={s.brandStory.ctaLabel} onChange={ctaLabel => patchSection('brandStory', { ctaLabel })} />
            <LinkField label="CTA link" value={s.brandStory.ctaLink} onChange={ctaLink => patchSection('brandStory', { ctaLink })} />
          </div>
          <ArrayEditor items={s.brandStory.chapters} max={5} label="chapter"
            create={() => ({ num: '04', eyebrow: 'New chapter', title: 'A new story.', text: 'Chapter copy.', detail: '', img: '/images/ref/camp-0.png', inset: '', insetLabel: '' })}
            onChange={chapters => patchSection('brandStory', { chapters })}
            render={(it, p) => <div className="form-grid cols-2">
              <TextField label="Chapter number" value={it.num} onChange={num => p({ num })} hint="Two digits, e.g. 01" />
              <TextField label="Eyebrow" value={it.eyebrow} onChange={eyebrow => p({ eyebrow })} />
              <div className="span-2"><TextField label="Title" value={it.title} onChange={title => p({ title })} /></div>
              <div className="span-2"><TextField label="Body copy" multiline value={it.text} onChange={text => p({ text })} /></div>
              <div className="span-2"><TextField label="Detail pill" value={it.detail} onChange={detail => p({ detail })} /></div>
              <ImageField label="Main image" value={it.img} onChange={img => p({ img })} onError={setErr} />
              <ImageField label="Inset image (optional)" value={it.inset} onChange={inset => p({ inset })} onError={setErr} />
              <TextField label="Inset label" value={it.insetLabel} onChange={insetLabel => p({ insetLabel })} />
            </div>} />
        </div>
      );
      case 'values': return (
        <div className="admin-stack">
          <HeadingFields group={s.values} change={p => patchSection('values', p)} />
          <ArrayEditor items={s.values.items} max={6} label="promise"
            create={(): ValueItem => ({ icon: 'leaf', title: 'New promise', text: 'Describe our promise.' })}
            onChange={items => patchSection('values', { items })}
            render={(it, p) => <div className="form-grid cols-2">
              <TextField label="Title" value={it.title} onChange={title => p({ title })} />
              <div>
                <label className="label">Icon</label>
                <select className="select" value={it.icon} onChange={e => p({ icon: e.target.value as any })}>
                  {['leaf', 'sparkle', 'shield', 'heart', 'gift', 'star', 'check', 'package', 'truck', 'tag', 'home', 'phone', 'mail', 'info'].map(i => <option key={i} value={i}>{i}</option>)}
                </select>
              </div>
              <div className="span-2"><TextField label="Description" multiline value={it.text} onChange={text => p({ text })} /></div>
            </div>} />
        </div>
      );
      case 'testimonials': return (
        <div className="admin-stack">
          <HeadingFields group={s.testimonials} change={p => patchSection('testimonials', p)} />
          <p className="muted">Reviews are managed under <Link href="/admin/cms">Content (CMS) → Testimonials</Link>.</p>
        </div>
      );
      case 'faqs': return (
        <div className="admin-stack">
          <HeadingFields group={s.faqs} change={p => patchSection('faqs', p)} />
          <TextField label="Description" multiline value={s.faqs.description} onChange={description => patchSection('faqs', { description })} />
          <TextField label="WhatsApp CTA label" value={s.faqs.ctaLabel} onChange={ctaLabel => patchSection('faqs', { ctaLabel })} />
          <p className="muted">FAQ questions and answers are managed under <Link href="/admin/cms">Content (CMS) → FAQs</Link>.</p>
        </div>
      );
      case 'closing': return (
        <div className="admin-stack">
          <div className="form-grid cols-2">
            <TextField label="Eyebrow" value={s.closing.eyebrow} onChange={eyebrow => patchSection('closing', { eyebrow })} />
            <TextField label="Note over image" value={s.closing.note} onChange={note => patchSection('closing', { note })} />
            <TextField label="Heading (before)" value={s.closing.headingBefore} onChange={headingBefore => patchSection('closing', { headingBefore })} />
            <TextField label="Heading (accent)" value={s.closing.headingAccent} onChange={headingAccent => patchSection('closing', { headingAccent })} />
            <TextField label="Heading (after)" value={s.closing.headingAfter} onChange={headingAfter => patchSection('closing', { headingAfter })} />
            <div />
            <div className="span-2"><TextField label="Copy" multiline value={s.closing.copy} onChange={copy => patchSection('closing', { copy })} /></div>
            <ImageField label="Closing image" value={s.closing.image} onChange={image => patchSection('closing', { image })} onError={setErr} />
            <TextField label="Image alt text" value={s.closing.imageAlt} onChange={imageAlt => patchSection('closing', { imageAlt })} />
          </div>
          <CtaFields label="Primary CTA" cta={s.closing.primaryCta} change={primaryCta => patchSection('closing', { primaryCta })} />
          <CtaFields label="Secondary CTA" cta={s.closing.secondaryCta} change={secondaryCta => patchSection('closing', { secondaryCta })} />
        </div>
      );
      case 'newsletter': return (
        <div className="form-grid cols-2">
          <TextField label="Eyebrow" value={s.newsletter.eyebrow} onChange={eyebrow => patchSection('newsletter', { eyebrow })} />
          <div />
          <TextField label="Heading (before)" value={s.newsletter.headingBefore} onChange={headingBefore => patchSection('newsletter', { headingBefore })} />
          <TextField label="Heading (accent)" value={s.newsletter.headingAccent} onChange={headingAccent => patchSection('newsletter', { headingAccent })} />
          <TextField label="Heading (after)" value={s.newsletter.headingAfter} onChange={headingAfter => patchSection('newsletter', { headingAfter })} />
          <div />
          <div className="span-2"><TextField label="Description" multiline value={s.newsletter.description} onChange={description => patchSection('newsletter', { description })} /></div>
          <TextField label="Button label" value={s.newsletter.ctaLabel} onChange={ctaLabel => patchSection('newsletter', { ctaLabel })} />
          <TextField label="Success message" value={s.newsletter.successMessage} onChange={successMessage => patchSection('newsletter', { successMessage })} />
        </div>
      );
      case 'siteLinks': return (
        <div className="form-grid cols-2">
          <ImageField label="Site logo image" value={s.siteLinks.logoUrl} onChange={logoUrl => patchSection('siteLinks', { logoUrl })} onError={setErr} disallowSvg />
          <div className="span-2">
            <p className="muted" style={{ fontSize: '.82rem' }}>
              Logo size: recommended 360 × 84 px (transparent PNG/WebP, 2× for retina) for the header’s 180 × 42 px slot. JPG/PNG/WebP/GIF/AVIF up to 8 MB; SVG is not accepted.
            </p>
          </div>
          <LinkField label="WhatsApp URL" value={s.siteLinks.whatsappUrl} onChange={whatsappUrl => patchSection('siteLinks', { whatsappUrl })} hint="Store chat link: https://wa.me/919187702983" />
          <TextField label="Support email" value={s.siteLinks.email} onChange={email => patchSection('siteLinks', { email })} />
          <LinkField label="Instagram URL (optional)" value={s.siteLinks.instagramUrl} onChange={instagramUrl => patchSection('siteLinks', { instagramUrl })} />
          <LinkField label="Facebook URL (optional)" value={s.siteLinks.facebookUrl} onChange={facebookUrl => patchSection('siteLinks', { facebookUrl })} />
          <TextField label="Announcement bar · main text" value={s.siteLinks.announcement.text} onChange={text => patchSection('siteLinks', { announcement: { ...s.siteLinks.announcement, text } })} />
          <TextField label="Announcement bar · secondary text" value={s.siteLinks.announcement.secondary} onChange={secondary => patchSection('siteLinks', { announcement: { ...s.siteLinks.announcement, secondary } })} />
          <TextField label="Announcement bar · chat label" value={s.siteLinks.announcement.chatLabel} onChange={chatLabel => patchSection('siteLinks', { announcement: { ...s.siteLinks.announcement, chatLabel } })} />
        </div>
      );
    }
  };

  const editor = (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <p className="muted" style={{ margin: 0 }}>Edit every headline, image, link and scroll chapter on the homepage. Revision #{revision}.</p>
        <div className="admin-toolbar-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => load()}>Reload</button>
          <button type="button" className="btn btn-outline btn-sm" onClick={reset} disabled={saving}>Reset to defaults</button>
          <Link href="/" className="btn btn-outline btn-sm">View storefront <Icon name="arrow" size={15} /></Link>
          <button type="button" className="btn btn-primary btn-sm" onClick={save} disabled={saving || loading}>
            {saving ? 'Saving…' : 'Save homepage'}
          </button>
        </div>
      </div>

      {msg && <p className="notice notice--success">{msg}</p>}
      {err && <p className="notice notice--error">{err}</p>}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 18 }} role="tablist" aria-label="Homepage sections">
        {SECTIONS.map(sec => (
          <button key={sec.key} type="button" role="tab" aria-selected={section === sec.key}
            className={`chip soft ${section === sec.key ? 'active' : ''}`} onClick={() => setSection(sec.key)}>
            {sec.label}
          </button>
        ))}
      </div>

      <section className="panel">
        <div className="panel-head">
          <div><p className="eyebrow">Section</p><h2 style={{ marginTop: 6 }}>{SECTIONS.find(x => x.key === section)?.label}</h2></div>
          <Icon name="edit" size={20} />
        </div>
        {loading ? <p className="muted">Loading homepage content…</p> : renderSection()}
      </section>
    </>
  );

  return embedded ? editor : <AdminShell title="Homepage Editor">{editor}</AdminShell>;
}

export default function HomepageEditor({ embedded = false }: { embedded?: boolean }) {
  return <AdminHomeEditor embedded={embedded} />;
}
