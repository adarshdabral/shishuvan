import { z } from 'zod';
import { HomeContent } from '../models/Content.js';
import { BUSINESS_EMAIL, DEFAULT_HOME_CONTENT, WHATSAPP_NUMBER, WHATSAPP_URL } from '../config/defaultHomeContent.js';
import { HttpError } from '../utils/httpError.js';
import { cleanupRemovedMedia } from './mediaCleanupService.js';

const CACHE_TTL_MS = 30_000;
let cache = null;

export function invalidateHomeContentCache() {
  cache = null;
}

const text = (max = 300, min = 1) => z.string().trim().min(min).max(max);
const maybeText = (max = 300) => z.string().trim().max(max);

function isSafeRelativePath(value) {
  return value.startsWith('/') && !value.startsWith('//') && !value.includes('..') && !value.includes('\\');
}
function isHttpsUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !!u.hostname && !u.username && !u.password;
  } catch { return false; }
}
export function isSafeImageUrl(value) {
  return isSafeRelativePath(value) || isHttpsUrl(value);
}
export function isSafeLink(value) {
  return value === '' || isSafeRelativePath(value) || (value.startsWith('#') && /^#[a-zA-Z0-9_-]+$/.test(value)) || isHttpsUrl(value);
}

const imageUrl = text(1000).refine(isSafeImageUrl, 'Use a site-relative path or an https:// image URL');
const optionalImageUrl = maybeText(1000).refine(v => v === '' || isSafeImageUrl(v), 'Use a site-relative path or an https:// image URL');
const optionalLogoUrl = optionalImageUrl.refine(v => !/\.svg(?:$|[?#])/i.test(v), 'SVG logos are not accepted; upload a raster image');
const link = text(1000).refine(isSafeLink, 'Use a site-relative path, #anchor, or https:// URL');
const optionalLink = maybeText(1000).refine(isSafeLink, 'Use a site-relative path, #anchor, or https:// URL');
const optionalHttps = maybeText(1000).refine(v => v === '' || isHttpsUrl(v), 'Use an https:// URL');
const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a 6-digit hex colour');
const cta = z.object({ label: text(80), link }).strict();
const heading = z.object({
  eyebrow: maybeText(80),
  headingBefore: maybeText(200),
  headingAccent: text(200),
  headingAfter: maybeText(200),
}).strict();

const valueSchema = z.object({ value: text(60), label: text(80) }).strict();
const stageSchema = z.object({
  name: text(60), range: text(60), sizes: text(40), ageParam: maybeText(80),
  quote: text(200), text: text(600), img: imageUrl, tint: hexColor,
}).strict();
const categorySchema = z.object({
  name: text(80), slug: text(80).regex(/^[a-z0-9-]+$/, 'Use a lowercase slug'),
  desc: text(160), img: imageUrl, tone: z.enum(['lilac', 'blush', 'milk']),
  size: z.enum(['big', 'small', 'wide']),
}).strict();
const showcaseItemSchema = z.object({
  name: text(120), desc: text(300), age: maybeText(40),
  price: z.number().int().min(0).max(10_000_000),
  img: imageUrl, slug: maybeText(160).refine(v => v === '' || /^[a-z0-9-]+$/.test(v), 'Use a product slug'),
}).strict();
const storyChapterSchema = z.object({
  num: z.string().regex(/^0[1-9]$/), eyebrow: text(100), title: text(160),
  text: text(700), detail: maybeText(160), img: imageUrl,
  inset: optionalImageUrl, insetLabel: maybeText(80),
}).strict();
const valueItemSchema = z.object({
  icon: z.enum(['leaf', 'sparkle', 'shield', 'heart', 'gift', 'star', 'check', 'package', 'truck', 'tag', 'home', 'phone', 'mail', 'info']),
  title: text(100), text: text(500),
}).strict();

export const homeContentSchema = z.object({
  hero: z.object({
    pill: maybeText(60), titleBefore: text(120), titleAccent: text(120), subtitle: text(500),
    primaryCta: cta, secondaryCta: cta,
    trust: z.array(valueSchema).min(1).max(6),
    image: imageUrl, imageAlt: text(200),
    insetImage: optionalImageUrl, insetAlt: maybeText(200),
    insetBadge: maybeText(60), insetTitle: maybeText(100), insetMeta: maybeText(120),
    insetLink: optionalLink, stickerText: maybeText(100),
  }).strict(),
  marquee: z.array(text(80)).min(1).max(20),
  stages: heading.extend({
    description: maybeText(400), ctaLabel: maybeText(80), ctaLink: optionalLink,
    items: z.array(stageSchema).min(1).max(8),
  }).strict(),
  categories: heading.extend({
    ctaLabel: maybeText(80), ctaLink: optionalLink,
    items: z.array(categorySchema).min(1).max(8),
  }).strict(),
  highlights: heading.strict(),
  showcase: heading.extend({
    description: maybeText(400),
    items: z.array(showcaseItemSchema).min(1).max(6),
  }).strict(),
  featured: heading.extend({
    description: maybeText(400), ctaLabel: maybeText(80), ctaLink: optionalLink,
  }).strict(),
  brandStory: z.object({
    staticHeading: text(200), ctaLabel: maybeText(80), ctaLink: optionalLink,
    chapters: z.array(storyChapterSchema).min(1).max(5),
  }).strict(),
  values: heading.extend({ items: z.array(valueItemSchema).min(1).max(6) }).strict(),
  testimonials: heading.strict(),
  faqs: heading.extend({
    description: maybeText(400), ctaLabel: maybeText(80),
  }).strict(),
  closing: z.object({
    eyebrow: maybeText(100), headingBefore: maybeText(200), headingAccent: text(200), headingAfter: maybeText(200),
    copy: text(600), image: imageUrl, imageAlt: text(200), note: maybeText(120),
    primaryCta: cta, secondaryCta: cta,
  }).strict(),
  newsletter: z.object({
    eyebrow: maybeText(80), headingBefore: maybeText(200), headingAccent: text(200), headingAfter: maybeText(200),
    description: text(400), ctaLabel: text(80), successMessage: text(200),
  }).strict(),
  siteLinks: z.object({
    logoUrl: optionalLogoUrl,
    whatsappUrl: optionalHttps.refine(isOfficialWhatsappUrl, `Use the store WhatsApp link: ${WHATSAPP_URL}`),
    email: maybeText(160).refine(v => v === '' || z.string().email().safeParse(v).success, 'Invalid email address'),
    instagramUrl: optionalHttps,
    facebookUrl: optionalHttps,
    announcement: z.object({
      text: maybeText(160),
      secondary: maybeText(160),
      chatLabel: maybeText(60),
    }).strict(),
  }).strict(),
}).strict();

function mergeDefaults(stored, defaults = DEFAULT_HOME_CONTENT) {
  if (Array.isArray(defaults) || typeof defaults !== 'object' || defaults === null) return stored ?? defaults;
  const out = {};
  for (const key of Object.keys(defaults)) {
    out[key] = (stored && typeof stored === 'object' && key in stored)
      ? mergeDefaults(stored[key], defaults[key])
      : defaults[key];
  }
  return out;
}

/** Business contact details are fixed; normalize legacy CMS values on read and save. */
function normalizeContactLinks(content) {
  if (content?.siteLinks) {
    content.siteLinks.email = BUSINESS_EMAIL;
    content.siteLinks.whatsappUrl = WHATSAPP_URL;
  }
  return content;
}

function isOfficialWhatsappUrl(value) {
  if (value === '' || value === WHATSAPP_URL) return true;
  try {
    const u = new URL(value);
    const isWhatsAppHost = u.hostname === 'wa.me' || u.hostname === 'api.whatsapp.com' || u.hostname === 'www.whatsapp.com';
    const phone = u.hostname === 'wa.me'
      ? u.pathname.replace(/^\/+/, '').split('/')[0]
      : u.searchParams.get('phone');
    return u.protocol === 'https:' && isWhatsAppHost && phone?.replace(/\D/g, '') === WHATSAPP_NUMBER;
  } catch { return false; }
}

export async function getHomeContentRecord() {
  const doc = await HomeContent.findOne({ key: 'home' }).lean();
  const content = normalizeContactLinks(mergeDefaults(doc?.content, DEFAULT_HOME_CONTENT));
  const revision = doc?.revision ?? 0;
  return { content, revision, updatedAt: doc?.updatedAt ?? null };
}

export async function getPublicHomeContent() {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.content;
  const { content } = await getHomeContentRecord();
  cache = { content, at: Date.now() };
  return content;
}

export async function saveHomeContent(payload, expectedRevision) {
  const parsed = homeContentSchema.safeParse(payload?.content ?? payload);
  if (!parsed.success) {
    throw new HttpError(400, 'Invalid homepage content', parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`));
  }
  const cleanPayload = normalizeContactLinks(parsed.data);
  const doc = await HomeContent.findOne({ key: 'home' });
  const currentRevision = doc?.revision ?? 0;
  if (expectedRevision !== undefined && Number(expectedRevision) !== currentRevision) {
    throw new HttpError(409, 'Homepage content was updated elsewhere. Reload and try again.');
  }
  const currentContent = normalizeContactLinks(mergeDefaults(doc?.content, DEFAULT_HOME_CONTENT));
  await cleanupRemovedMedia(currentContent, cleanPayload, {
    homeContents: doc ? [doc._id] : [],
  });
  const nextRevision = currentRevision + 1;
  const saved = doc
    ? await HomeContent.findByIdAndUpdate(doc._id, { $set: { content: cleanPayload, revision: nextRevision } }, { new: true }).lean()
    : await HomeContent.create({ key: 'home', content: cleanPayload, revision: nextRevision });
  invalidateHomeContentCache();
  return { content: normalizeContactLinks(mergeDefaults(saved.content, DEFAULT_HOME_CONTENT)), revision: saved.revision, updatedAt: saved.updatedAt };
}

export async function resetHomeContent() {
  return saveHomeContent(DEFAULT_HOME_CONTENT);
}
