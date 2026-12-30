// Global, store-wide age group attribute.
// These are the ONLY permitted predefined age groups for the entire e-commerce store.
// They are a product-level attribute, independent of product categories.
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

export const AGE_GROUP_LABELS = Object.freeze(AGE_GROUPS.map((g) => g.label));

// Lookup label -> { min, max } for range-based overlap calculations.
export const AGE_GROUP_RANGES = Object.freeze(
  Object.fromEntries(AGE_GROUPS.map((g) => [g.label, { min: g.minAgeMonths, max: g.maxAgeMonths }]))
);

export function isValidAgeGroup(value) {
  return AGE_GROUP_LABELS.includes(value);
}

// Parse a delimited list of age groups from CSV/API input, rejecting any
// arbitrary value so the predefined store-wide list is the only source of truth.
export function parseAgeGroupList(value) {
  if (value == null || value === '') return { labels: [], invalid: [] };
  const raw = Array.isArray(value) ? value : String(value).split(/[,|;]/);
  const labels = [];
  const invalid = [];
  for (const entry of raw) {
    const label = String(entry || '').trim();
    if (!label) continue;
    if (AGE_GROUP_LABELS.includes(label)) {
      if (!labels.includes(label)) labels.push(label);
    } else {
      invalid.push(label);
    }
  }
  return { labels, invalid };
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
