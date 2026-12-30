import { Settings, DEFAULT_STORE_SETTINGS } from '../models/Settings.js';
import { isCashfreeConfigured } from './cashfreeService.js';

// Settings are read on many storefront requests. Cache for a short TTL so we
// don't hit MongoDB on every cart render; admin writes invalidate immediately.
const CACHE_TTL_MS = 30_000;
let cache = null;
let cachedAt = 0;

function normalize(doc) {
  const source = doc?.toObject ? doc.toObject() : (doc || {});
  return {
    giftWrap: { ...DEFAULT_STORE_SETTINGS.giftWrap, ...(source.giftWrap || {}) },
    customMessage: { ...DEFAULT_STORE_SETTINGS.customMessage, ...(source.customMessage || {}) },
  };
}

export function invalidateSettingsCache() {
  cache = null;
  cachedAt = 0;
}

export async function getStoreSettings() {
  if (cache && Date.now() - cachedAt < CACHE_TTL_MS) return cache;
  const doc = await Settings.findOne({ key: 'store' }).lean();
  cache = normalize(doc || DEFAULT_STORE_SETTINGS);
  cachedAt = Date.now();
  return cache;
}

export async function updateStoreSettings(update) {
  const current = await getStoreSettings();
  const next = {
    giftWrap: { ...current.giftWrap, ...(update.giftWrap || {}) },
    customMessage: { ...current.customMessage, ...(update.customMessage || {}) },
  };
  await Settings.findOneAndUpdate(
    { key: 'store' },
    { $set: { key: 'store', ...next } },
    { upsert: true, new: true, runValidators: true }
  );
  invalidateSettingsCache();
  return getStoreSettings();
}

// Public shape: everything the storefront needs, nothing administrative.
export function toPublicSettings(settings) {
  return {
    paymentsEnabled: isCashfreeConfigured(),
    giftWrap: {
      enabled: !!settings.giftWrap.enabled,
      price: settings.giftWrap.price,
      label: settings.giftWrap.label,
      description: settings.giftWrap.description,
    },
    customMessage: {
      enabled: !!settings.customMessage.enabled,
      price: settings.customMessage.price,
      maxLength: settings.customMessage.maxLength,
      label: settings.customMessage.label,
      description: settings.customMessage.description,
    },
  };
}

// Server-side enforcement: extras are never trusted from the client.
export function resolveExtras(raw = {}, settings) {
  const wantsWrap = raw.giftWrap === true;
  const giftWrap = !!(settings.giftWrap.enabled && wantsWrap);
  const rawMessage = typeof raw.customMessage === 'string' ? raw.customMessage.trim() : '';
  const customMessage = settings.customMessage.enabled ? rawMessage.slice(0, settings.customMessage.maxLength) : '';
  const giftWrapCharge = giftWrap ? settings.giftWrap.price : 0;
  const customMessageCharge = customMessage ? settings.customMessage.price : 0;
  return { giftWrap, customMessage, giftWrapCharge, customMessageCharge };
}
