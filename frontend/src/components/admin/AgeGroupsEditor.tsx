'use client';

export const PREDEFINED_AGE_GROUPS = [
  '0–3M', '3–6M', '6–9M', '6–12M', '9–12M', '12–18M', '18–24M', '1–2Y', '2–3Y', '3–5Y',
] as const;

// Store-wide product age group attribute. Only the ten predefined values are allowed;
// admins select multiple, but can never create arbitrary new age groups.
export function AgeGroupsEditor({ value, onChange, options }: {
  value: string[];
  onChange: (next: string[]) => void;
  options?: readonly string[];
}) {
  const allowed = options && options.length ? options : PREDEFINED_AGE_GROUPS;
  const toggle = (label: string) => {
    onChange(value.includes(label) ? value.filter(v => v !== label) : [...value, label]);
  };
  return (
    <div className="age-editor">
      <p className="eyebrow">Global age groups</p>
      <p className="muted" style={{ fontSize: '.8rem', margin: '4px 0 10px' }}>
        Select every age stage this product suits. These are store-wide attributes available as customer filters.
      </p>
      <div className="age-options" role="group" aria-label="Product age groups">
        {allowed.map(label => (
          <label key={label} className={`age-option ${value.includes(label) ? 'selected' : ''}`}>
            <input type="checkbox" checked={value.includes(label)} onChange={() => toggle(label)} />
            <span>{label}</span>
          </label>
        ))}
      </div>
      <style jsx>{`
        .age-options { display: flex; flex-wrap: wrap; gap: 8px; }
        .age-option { display: inline-flex; align-items: center; gap: 7px; padding: 8px 13px; border-radius: 999px; border: 1px solid var(--line); background: #fff; font-size: .82rem; font-weight: 600; cursor: pointer; transition: all .16s; }
        .age-option:hover { border-color: rgb(var(--brand-300)); }
        .age-option.selected { background: rgb(var(--brand-100)); border-color: var(--primary); color: rgb(var(--brand-700)); }
        .age-option input { width: 15px; height: 15px; margin: 0; accent-color: var(--primary); }
      `}</style>
    </div>
  );
}
