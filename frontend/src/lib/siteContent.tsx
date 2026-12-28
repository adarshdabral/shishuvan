'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { api } from './api';

export type Cta = { label: string; link: string };
export type HeadingGroup = {
  eyebrow: string;
  headingBefore: string;
  headingAccent: string;
  headingAfter: string;
};
export type ValuePair = { value: string; label: string };
export type StageItem = {
  name: string; range: string; sizes: string; ageParam: string;
  quote: string; text: string; img: string; tint: string;
};
export type CategoryItem = {
  name: string; slug: string; desc: string; img: string;
  tone: 'lilac' | 'blush' | 'milk'; size: 'big' | 'small' | 'wide';
};
export type ShowcaseItem = {
  name: string; desc: string; age: string; price: number; img: string; slug: string;
};
export type StoryChapter = {
  num: string; eyebrow: string; title: string; text: string; detail: string;
  img: string; inset: string; insetLabel: string;
};
export type ValueItem = {
  icon: 'leaf' | 'sparkle' | 'shield' | 'heart' | 'gift' | 'star' | 'check' | 'package' | 'truck' | 'tag' | 'home' | 'phone' | 'mail' | 'info';
  title: string; text: string;
};

/** Fixed business contact details shown across the storefront. */
export const BUSINESS_EMAIL = 'shishuvanstore@gmail.com';
export const WHATSAPP_NUMBER = '919187702983';
export const WHATSAPP_URL = `https://wa.me/${WHATSAPP_NUMBER}`;

/** Resolves any chat link to the official ShishuVan WhatsApp click-to-chat URL. */
export function whatsappChatUrl(value?: string) {
  if (value) {
    try {
      const u = new URL(value);
      const isWhatsAppHost = u.hostname === 'wa.me' || u.hostname === 'api.whatsapp.com' || u.hostname === 'www.whatsapp.com';
      const phone = u.hostname === 'wa.me'
        ? u.pathname.replace(/^\/+/, '').split('/')[0]
        : u.searchParams.get('phone');
      if (u.protocol === 'https:' && isWhatsAppHost && phone?.replace(/\D/g, '') === WHATSAPP_NUMBER) {
        return u.toString();
      }
    } catch {}
  }
  return WHATSAPP_URL;
}

export type HomeContent = {
  hero: {
    pill: string; titleBefore: string; titleAccent: string; subtitle: string;
    primaryCta: Cta; secondaryCta: Cta; trust: ValuePair[];
    image: string; imageAlt: string; insetImage: string; insetAlt: string;
    insetBadge: string; insetTitle: string; insetMeta: string; insetLink: string;
    stickerText: string;
  };
  marquee: string[];
  stages: HeadingGroup & { description: string; ctaLabel: string; ctaLink: string; items: StageItem[] };
  categories: HeadingGroup & { ctaLabel: string; ctaLink: string; items: CategoryItem[] };
  highlights: HeadingGroup;
  showcase: HeadingGroup & { description: string; items: ShowcaseItem[] };
  featured: HeadingGroup & { description: string; ctaLabel: string; ctaLink: string };
  brandStory: { staticHeading: string; ctaLabel: string; ctaLink: string; chapters: StoryChapter[] };
  values: HeadingGroup & { items: ValueItem[] };
  testimonials: HeadingGroup;
  faqs: HeadingGroup & { description: string; ctaLabel: string };
  closing: HeadingGroup & {
    copy: string; image: string; imageAlt: string; note: string;
    primaryCta: Cta; secondaryCta: Cta;
  };
  newsletter: HeadingGroup & { description: string; ctaLabel: string; successMessage: string };
  siteLinks: {
    logoUrl: string; whatsappUrl: string; email: string; instagramUrl: string; facebookUrl: string;
    announcement: { text: string; secondary: string; chatLabel: string };
  };
};

// Mirrors backend/src/config/defaultHomeContent.js exactly.
export const DEFAULT_HOME_CONTENT: HomeContent = {
  hero: {
    pill: 'New Season',
    titleBefore: 'Little things.',
    titleAccent: 'Big love.',
    subtitle: 'Thoughtfully made babycare and kidswear for every tiny chapter — soft on delicate skin, joyful to wear, and priced for the exact age you need.',
    primaryCta: { label: 'Shop the collection', link: '/shop' },
    secondaryCta: { label: 'Explore by age', link: '#growing' },
    trust: [
      { value: '0–16 yrs', label: 'Age-specific fits' },
      { value: 'GOTS cotton', label: 'Kind to skin' },
      { value: '4.9 ★', label: 'Parent approved' },
    ],
    image: '/images/ref/feat-2.png',
    imageAlt: 'Child in a cream dress with blush ruffles among paper flowers',
    insetImage: '/images/ref/col-newborn.webp',
    insetAlt: 'Newborn essentials',
    insetBadge: 'Bestseller',
    insetTitle: 'Newborn Essentials',
    insetMeta: 'From ₹890 · Shop now →',
    insetLink: '/shop',
    stickerText: 'Made with\nextra care',
  },
  marquee: [
    'GOTS-certified cotton', 'Age-perfect fit', 'Hand-illustrated prints',
    'Gift wrap available', '0–16 years', 'Small-batch quality',
  ],
  stages: {
    eyebrow: 'Chapter by chapter',
    headingBefore: 'Growing up, ',
    headingAccent: 'beautifully.',
    headingAfter: '',
    description: 'Six little chapters, each with its own colours, fabrics and fit. Tap an age to see what we’ve made for them.',
    ctaLabel: 'Shop all ages',
    ctaLink: '/shop',
    items: [
      { name: 'Newborn', range: '0–3 months', sizes: '0–3M', ageParam: '0-3 months', quote: 'From the first cuddle…', text: 'Cloud-soft muslin, wrap closures that never disturb sleep, and not a single scratchy seam. Welcome home, little one.', img: '/images/ref/stage-0.webp', tint: '#FFF0F4' },
      { name: 'Infants', range: '3–12 months', sizes: '3–12M', ageParam: '3-6 months', quote: 'To the first roll, reach & giggle…', text: 'Two-way zips for 3 a.m. changes, fold-over mittens and prints drawn to be stared at during tummy time.', img: '/images/ref/stage-1.webp', tint: '#F1EAFF' },
      { name: 'Toddlers', range: '1–3 years', sizes: '1–3Y', ageParam: '1-2 years', quote: 'To the first little adventure…', text: 'Reinforced knees, grippy details and rompers built for puddles, parks and very serious expeditions to the garden gate.', img: '/images/ref/stage-2.webp', tint: '#E9F6EF' },
      { name: 'Little Kids', range: '4–6 years', sizes: '4–6Y', ageParam: '3-4 years', quote: 'To twirls, tales & dress-up days…', text: 'Party dresses that survive the playground, capes on Tuesdays, and pockets — always, properly, pockets.', img: '/images/ref/stage-3.png', tint: '#FFF5E6' },
      { name: 'Big Kids', range: '7–12 years', sizes: '7–12Y', ageParam: '6-12 months', quote: 'To discovering their own style…', text: 'They choose now. We just make sure the quality, comfort and confidence keep up with their opinions.', img: '/images/ref/stage-4.webp', tint: '#EAF2FF' },
      { name: 'Teens', range: '13–16 years', sizes: '13–16Y', ageParam: '3-4 years', quote: 'Every age. Every moment. Every expression.', text: 'Streetwear silhouettes, editorial cuts and zero “kids’ department” energy. Fashion that takes them seriously.', img: '/images/ref/stage-5.webp', tint: '#F3E8FF' },
    ],
  },
  categories: {
    eyebrow: 'Browse by need',
    headingBefore: 'Everything for their ',
    headingAccent: 'everyday.',
    headingAfter: '',
    ctaLabel: 'View full catalog →',
    ctaLink: '/shop',
    items: [
      { name: 'Baby Clothing', slug: 'baby-clothing', desc: 'Soft layers for every wiggle', img: '/images/ref/col-newborn.webp', tone: 'lilac', size: 'big' },
      { name: 'Baby Skincare', slug: 'baby-skincare', desc: 'Gentle everyday care', img: '/images/ref/prod-muslin.webp', tone: 'blush', size: 'small' },
      { name: 'Feeding Essentials', slug: 'feeding-essentials', desc: 'Happy mealtimes, less mess', img: '/images/ref/prod-romper.webp', tone: 'milk', size: 'small' },
      { name: 'Baby Accessories', slug: 'baby-accessories', desc: 'The little finishing touches', img: '/images/ref/col-everyday.webp', tone: 'lilac', size: 'wide' },
    ],
  },
  highlights: {
    eyebrow: 'In the spotlight',
    headingBefore: 'Seasonal ',
    headingAccent: 'highlights.',
    headingAfter: '',
  },
  showcase: {
    eyebrow: 'Scroll the edit',
    headingBefore: 'Pieces made for ',
    headingAccent: 'their world.',
    headingAfter: '',
    description: 'Keep scrolling to meet three favourites — then shop the full collection below.',
    items: [
      { name: 'Starlight Muslin Wrap Set', desc: 'Newborn · GOTS cotton muslin', age: '0–3M', price: 1490, img: '/images/ref/prod-muslin.webp', slug: '' },
      { name: 'Meadow Explorer Romper', desc: 'Toddlers · reinforced knees', age: '1–3Y', price: 1890, img: '/images/ref/prod-romper.webp', slug: '' },
      { name: 'Garden Party Duo Set', desc: 'Big Kids · dress + blazer set', age: '7–9Y', price: 2990, img: '/images/ref/prod-duo.webp', slug: '' },
    ],
  },
  featured: {
    eyebrow: 'Loved by parents',
    headingBefore: 'Small things, ',
    headingAccent: 'big favourites.',
    headingAfter: '',
    description: 'Every price shown is for the exact age variant — no surprises at checkout.',
    ctaLabel: 'Shop all products',
    ctaLink: '/shop',
  },
  brandStory: {
    staticHeading: 'Three chapters, one little promise.',
    ctaLabel: 'Shop the edit',
    ctaLink: '/shop',
    chapters: [
      { num: '01', eyebrow: 'The Bloom Edit · SS ’26', title: 'A garden you can wear.', text: 'Oversized paper blooms, hand-ruffled tulle and dresses made to twirl in. Every piece begins as an illustration in our atelier, then becomes something they can actually live in.', detail: 'Hand-ruffled tulle · Paper-bloom prints', img: '/images/ref/camp-0.png', inset: '/images/ref/prod-muslin.webp', insetLabel: 'From sketch to stitch' },
      { num: '02', eyebrow: 'Twilight Stories', title: 'Drama they can actually play in.', text: 'Deep indigo tulle layered over soft cotton lining. No scratchy seams, no glitter that sheds — just magic tough enough to survive the playground and the bedtime encore.', detail: 'Soft cotton lining · Play-tested seams', img: '/images/ref/camp-1.png', inset: '/images/ref/prod-duo.webp', insetLabel: 'Made for make-believe' },
      { num: '03', eyebrow: 'Made to be handed down', title: 'For this chapter & the next.', text: 'Reinforced knees, adjustable waists and fabrics that soften with every wash. Thoughtfully made for little ones now, and the next child who gets to love them too.', detail: 'Reinforced knees · Grow-with-me hems', img: '/images/ref/camp-2.webp', inset: '/images/ref/prod-romper.webp', insetLabel: 'Loved twice over' },
    ],
  },
  values: {
    eyebrow: 'The ShishuVan promise',
    headingBefore: 'Drawn first. ',
    headingAccent: 'Sewn with care.',
    headingAfter: '',
    items: [
      { icon: 'leaf', title: 'Kind fabrics only', text: 'GOTS-certified cottons, tag-free necklines and flat seams. If it isn’t soft enough for a newborn nap, it doesn’t leave our atelier.' },
      { icon: 'sparkle', title: 'Hand-drawn motifs', text: 'Stars, clouds and butterflies begin as pencil sketches, then become embroidery, prints and the little details children hunt for.' },
      { icon: 'shield', title: 'Built for the next chapter', text: 'Adjustable waists, grow-with-me hems and quality that lasts through hand-me-downs and playground adventures.' },
    ],
  },
  testimonials: {
    eyebrow: 'Words from home',
    headingBefore: 'What parents ',
    headingAccent: 'say.',
    headingAfter: '',
  },
  faqs: {
    eyebrow: 'Good to know',
    headingBefore: 'Questions parents ',
    headingAccent: 'often ask.',
    headingAfter: '',
    description: 'Still wondering about sizing, delivery or gifting? We’re a message away on WhatsApp.',
    ctaLabel: 'Chat with us',
  },
  closing: {
    eyebrow: 'Made for the moments that matter',
    headingBefore: 'Ready for their ',
    headingAccent: 'next chapter?',
    headingAfter: '',
    copy: 'Soft essentials, joyful outfits and thoughtful gifts — chosen by age, made with care, and ready to be loved.',
    image: '/images/ref/camp-2.webp',
    imageAlt: 'Softly styled children’s clothing, made to be loved and handed down',
    note: 'for every little chapter',
    primaryCta: { label: 'Shop the collection', link: '/shop' },
    secondaryCta: { label: 'Find their age', link: '#growing' },
  },
  newsletter: {
    eyebrow: 'Letters from the Van',
    headingBefore: 'First looks, tiny stories & ',
    headingAccent: '10% off',
    headingAfter: ' their first chapter.',
    description: 'Join our parent club for new drops, care notes and the occasional little surprise.',
    ctaLabel: 'Join the club',
    successMessage: 'Welcome to the story — we’ll be in touch.',
  },
  siteLinks: {
    logoUrl: '',
    whatsappUrl: WHATSAPP_URL,
    email: BUSINESS_EMAIL,
    instagramUrl: '',
    facebookUrl: '',
    announcement: {
      text: 'Made for every little stage · 0–16 years',
      secondary: 'Free shipping above ₹999 · Gift wrap available',
      chatLabel: 'Chat with us',
    },
  },
};

function clearContent(value: any): any {
  if (Array.isArray(value)) return [];
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, clearContent(item)]));
  }
  if (typeof value === 'string') return '';
  return value;
}

function clearHomeImages(content: HomeContent): HomeContent {
  return {
    ...content,
    hero: { ...content.hero, image: '', insetImage: '' },
    stages: { ...content.stages, items: content.stages.items.map(item => ({ ...item, img: '' })) },
    categories: { ...content.categories, items: content.categories.items.map(item => ({ ...item, img: '' })) },
    showcase: { ...content.showcase, items: content.showcase.items.map(item => ({ ...item, img: '' })) },
    brandStory: {
      ...content.brandStory,
      chapters: content.brandStory.chapters.map(chapter => ({ ...chapter, img: '', inset: '' })),
    },
    closing: { ...content.closing, image: '' },
  };
}

export const EMPTY_IMAGE_HOME_CONTENT = clearHomeImages(clearContent(DEFAULT_HOME_CONTENT) as HomeContent);

function mergeContent(remote: any): HomeContent {
  if (!remote || typeof remote !== 'object') return EMPTY_IMAGE_HOME_CONTENT;
  const merge = (def: any, val: any): any => {
    if (Array.isArray(def) || typeof def !== 'object' || def === null) return val !== undefined ? val : def;
    const out: any = {};
    for (const key of Object.keys(def)) {
      out[key] = val && typeof val === 'object' && key in val ? merge(def[key], val[key]) : def[key];
    }
    return out;
  };
  const content = merge(EMPTY_IMAGE_HOME_CONTENT, remote) as HomeContent;
  // Contact details are fixed store metadata: never let stale CMS values override them.
  content.siteLinks.email = BUSINESS_EMAIL;
  content.siteLinks.whatsappUrl = whatsappChatUrl(content.siteLinks.whatsappUrl);
  return content;
}

type SiteContentValue = {
  home: HomeContent;
  carousel: any[];
  featured: any[];
  testimonials: any[];
  faqs: any[];
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
};

const SiteContentContext = createContext<SiteContentValue>({
  home: EMPTY_IMAGE_HOME_CONTENT,
  carousel: [], featured: [], testimonials: [], faqs: [],
  loading: true,
  error: '',
  refresh: async () => {},
});

export function useSiteContent() {
  return useContext(SiteContentContext);
}

export function SiteContentProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<Omit<SiteContentValue, 'refresh'>>({
    home: EMPTY_IMAGE_HOME_CONTENT,
    carousel: [], featured: [], testimonials: [], faqs: [],
    loading: true,
    error: '',
  });

  const refresh = async () => {
    setState(current => ({
      ...current,
      home: EMPTY_IMAGE_HOME_CONTENT,
      carousel: [],
      featured: [],
      testimonials: [],
      faqs: [],
      loading: true,
      error: '',
    }));
    try {
      const data = await api('/catalog/landing');
      if (!data?.home || typeof data.home !== 'object') {
        throw new Error('Homepage content was missing from the catalog response.');
      }
      setState({
        home: mergeContent(data?.home),
        carousel: data?.carousel || [],
        featured: data?.featuredProducts || [],
        testimonials: data?.testimonials || [],
        faqs: data?.faqs || [],
        loading: false,
        error: '',
      });
    } catch (error) {
      console.error('Failed to load homepage content:', error);
      setState(current => ({
        ...current,
        loading: false,
        error: 'Could not load the latest homepage content. Please try again.',
      }));
    }
  };

  useEffect(() => { void refresh(); }, []);

  return (
    <SiteContentContext.Provider value={{ ...state, refresh }}>
      {children}
    </SiteContentContext.Provider>
  );
}
