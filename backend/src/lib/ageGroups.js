// Built-in age group presets. Products may also use admin-defined labels.
// Variants still carry their own age range (minAgeMonths/maxAgeMonths) for pricing & stock.
export const AGE_GROUPS = Object.freeze([
  { label: '0–3M', minAgeMonths: 0, maxAgeMonths: 3 },
  { label: '3–6M', minAgeMonths: 3, maxAgeMonths: 6 },
  { label: '6–9M', minAgeMonths: 6, maxAgeMonths: 9 },
  { label: '6–12M', minAgeMonths: 6, maxAgeMonths: 12 },
  { label: '9–12M', minAgeMonths: 9, maxAgeMonths: 12 },
  { label: '12–18M', minAgeMonths: 12, maxAgeMonths: 18 },
  { label: '18–24M', minAgeMonths: 18, maxAgeMonths: 24 },
  { label: '1–2Y', minAgeMonths: 12, maxAgeMonths: 24 },
  { label: '2–3Y', minAgeMonths: 24, maxAgeMonths: 36 },
  { label: '3–5Y', minAgeMonths: 36, maxAgeMonths: 60 },
]);

// Universal option: products tagged "All Ages" suit every age stage and remain
// visible under any age filter. It is a manual admin choice only and is never
// auto-derived from variant age ranges.
export const ALL_AGES_LABEL = 'All Ages';
export const AGE_GROUP_LABEL_MAX_LENGTH = 40;
export const MAX_AGE_GROUPS_PER_PRODUCT = 20;

export const AGE_GROUP_LABELS = Object.freeze([
  ...AGE_GROUPS.map((g) => g.label),
  ALL_AGES_LABEL,
]);

// Built-in labels map to ranges for variant overlap calculations.
export const AGE_GROUP_RANGES = Object.freeze({
  ...Object.fromEntries(AGE_GROUPS.map((g) => [g.label, { min: g.minAgeMonths, max: g.maxAgeMonths }])),
  [ALL_AGES_LABEL]: { min: 0, max: 240 },
});

export function isValidAgeGroup(value) {
  return normalizeAgeGroupLabel(value) !== null;
}

export function normalizeAgeGroupLabel(value) {
  if (typeof value !== 'string') return null;
  const label = value.trim().replace(/\s+/g, ' ');
  if (!label || label.length > AGE_GROUP_LABEL_MAX_LENGTH || /[,|;]/.test(label)) return null;
  return label.toLowerCase() === ALL_AGES_LABEL.toLowerCase() ? ALL_AGES_LABEL : label;
}

// "All Ages" is universal: combining it with specific labels is redundant.
export function normalizeAgeGroupSelection(labels) {
  const list = Array.isArray(labels) ? labels : [];
  const unique = [];
  const seen = new Set();
  for (const rawLabel of list) {
    const label = normalizeAgeGroupLabel(rawLabel);
    if (!label || seen.has(label.toLowerCase())) continue;
    seen.add(label.toLowerCase());
    unique.push(label);
  }
  return unique.some((label) => label === ALL_AGES_LABEL) ? [ALL_AGES_LABEL] : unique;
}

// Parse CSV age labels, preserving custom values while reporting malformed or
// case-insensitive duplicate entries.
export function parseAgeGroupList(value) {
  if (value == null || value === '') return { labels: [], invalid: [] };
  const raw = Array.isArray(value) ? value : String(value).split(/[,|;]/);
  const labels = [];
  const invalid = [];
  const seen = new Set();
  for (const entry of raw) {
    const original = String(entry ?? '').trim();
    const label = normalizeAgeGroupLabel(original);
    if (!label) {
      invalid.push(original || '(empty)');
      continue;
    }
    const key = label.toLowerCase();
    if (seen.has(key)) invalid.push(label);
    else {
      seen.add(key);
      labels.push(label);
    }
  }
  if (labels.length > MAX_AGE_GROUPS_PER_PRODUCT) {
    invalid.push(...labels.slice(MAX_AGE_GROUPS_PER_PRODUCT));
  }
  return {
    labels: normalizeAgeGroupSelection(labels.slice(0, MAX_AGE_GROUPS_PER_PRODUCT)),
    invalid,
  };
}

export function getAdditionalAgeGroupLabels(values) {
  const seen = new Set(AGE_GROUP_LABELS.map((label) => label.toLowerCase()));
  return [...new Set((values || [])
    .map(normalizeAgeGroupLabel)
    .filter((label) => {
      if (!label || seen.has(label.toLowerCase())) return false;
      seen.add(label.toLowerCase());
      return true;
    }))]
    .sort((a, b) => a.localeCompare(b));
}

// Derive global age groups strictly from verified variant age ranges:
// a group is included only when at least one active variant overlaps that
// group's predefined months range. No arbitrary assignments are made.
export function deriveAgeGroupsFromVariants(variants) {
  const active = (variants || []).filter(v => v.isActive !== false
    && Number.isFinite(Number(v.minAgeMonths)) && Number.isFinite(Number(v.maxAgeMonths)));
  return AGE_GROUPS
    .filter(group => active.some(v =>
      Math.min(Number(v.maxAgeMonths), group.maxAgeMonths) > Math.max(Number(v.minAgeMonths), group.minAgeMonths)))
    .map(group => group.label);
}
