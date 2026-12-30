'use client';

import { useId, useState } from 'react';

export const ALL_AGES_LABEL = 'All Ages';
export const MAX_AGE_GROUP_LABEL_LENGTH = 40;
const MAX_AGE_GROUPS = 20;

export const PREDEFINED_AGE_GROUPS = [
  '0–3M', '3–6M', '6–9M', '6–12M', '9–12M', '12–18M', '18–24M', '1–2Y', '2–3Y', '3–5Y',
] as const;

function cleanLabel(value: string) {
  const label = value.trim().replace(/\s+/g, ' ');
  if (!label || label.length > MAX_AGE_GROUP_LABEL_LENGTH || /[,|;]/.test(label)) return '';
  return label.toLowerCase() === ALL_AGES_LABEL.toLowerCase() ? ALL_AGES_LABEL : label;
}

export function AgeGroupsEditor({ value, onChange, options }: {
  value: string[];
  onChange: (next: string[]) => void;
  options?: readonly string[];
}) {
  const inputId = useId();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const allowed = options && options.length ? options : [...PREDEFINED_AGE_GROUPS, ALL_AGES_LABEL];
  const normalized = value.reduce<string[]>((labels, raw) => {
    const label = cleanLabel(raw);
    if (label && !labels.some(existing => existing.toLowerCase() === label.toLowerCase())) labels.push(label);
    return labels;
  }, []);
  const selected = normalized.includes(ALL_AGES_LABEL) ? [ALL_AGES_LABEL] : normalized;
  const selectedKeys = new Set(selected.map(label => label.toLowerCase()));

  const toggle = (label: string) => {
    const key = label.toLowerCase();
    const existing = selected.find(item => item.toLowerCase() === key);
    if (label === ALL_AGES_LABEL) {
      onChange(existing ? [] : [ALL_AGES_LABEL]);
    } else if (selected.includes(ALL_AGES_LABEL)) {
      onChange([label]);
    } else {
      if (!existing && selected.length >= MAX_AGE_GROUPS) {
        setError(`A product can have no more than ${MAX_AGE_GROUPS} age groups.`);
        return;
      }
      onChange(existing
        ? selected.filter(item => item.toLowerCase() !== key)
        : [...selected, label]);
    }
    setError('');
  };

  const addCustomLabel = () => {
    const label = cleanLabel(draft);
    if (!label) {
      setError(draft.trim()
        ? `Use a label up to ${MAX_AGE_GROUP_LABEL_LENGTH} characters without commas, pipes, or semicolons.`
        : 'Enter an age group label.');
      return;
    }
    if (selected.some(existing => existing.toLowerCase() === label.toLowerCase())) {
      setError('That age group is already selected.');
      return;
    }
    if (!selected.includes(ALL_AGES_LABEL) && selected.length >= MAX_AGE_GROUPS) {
      setError(`A product can have no more than ${MAX_AGE_GROUPS} age groups.`);
      return;
    }
    onChange(selected.includes(ALL_AGES_LABEL) ? [label] : [...selected, label]);
    setDraft('');
    setError('');
  };

  return (
    <div className="age-editor">
      <p className="eyebrow">Product age groups</p>
      <p className="muted" style={{ fontSize: '.8rem', margin: '4px 0 10px' }}>
        Select any existing labels or add custom labels. Choose <strong>All Ages</strong> to show the product across every age filter.
      </p>
      <div className="selected-options" role="group" aria-label="Selected product age groups">
        {selected.map(label => (
          <span key={label.toLowerCase()} className={`age-option selected ${label === ALL_AGES_LABEL ? 'age-option--universal' : ''}`}>
            {label}
            <button type="button" aria-label={`Remove age group ${label}`} onClick={() => toggle(label)}>×</button>
          </span>
        ))}
        {!selected.length && <span className="muted">No age groups selected.</span>}
      </div>
      <div className="age-options" role="group" aria-label="Existing age group labels">
        {allowed.filter(label => !selectedKeys.has(label.toLowerCase())).map(label => (
          <button key={label} type="button"
            className={`age-option ${label === ALL_AGES_LABEL ? 'age-option--universal' : ''}`}
            onClick={() => toggle(label)}>{label}</button>
        ))}
      </div>
      <div className="custom-age-group">
        <label className="sr-only" htmlFor={inputId}>Custom age group label</label>
        <input id={inputId} className="input" value={draft} maxLength={MAX_AGE_GROUP_LABEL_LENGTH}
          placeholder="Add a custom label (e.g. Preemie)" aria-label="Custom age group label"
          onChange={event => { setDraft(event.target.value); setError(''); }}
          onKeyDown={event => {
            if (event.key === 'Enter') {
              event.preventDefault();
              addCustomLabel();
            }
          }} />
        <button type="button" className="btn btn-outline btn-sm" onClick={addCustomLabel}>Add age group</button>
      </div>
      {error && <p className="age-error" role="alert">{error}</p>}
      <style jsx>{`
        .selected-options, .age-options { display: flex; flex-wrap: wrap; gap: 8px; }
        .selected-options { margin-bottom: 10px; }
        .age-option { display: inline-flex; align-items: center; gap: 7px; padding: 8px 13px; border-radius: 999px; border: 1px solid var(--line); background: #fff; color: var(--ink); font: inherit; font-size: .82rem; font-weight: 600; cursor: pointer; transition: all .16s; }
        .age-option:hover { border-color: rgb(var(--brand-300)); }
        .age-option.selected { background: rgb(var(--brand-100)); border-color: var(--primary); color: rgb(var(--brand-700)); }
        .age-option--universal { border-style: dashed; }
        .age-option.selected button { padding: 0; border: 0; background: transparent; color: inherit; font-size: 1.1rem; line-height: 1; cursor: pointer; }
        .custom-age-group { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
        .custom-age-group .input { flex: 1; min-width: 180px; }
        .age-error { color: #dc2626; font-size: .82rem; margin-top: 8px; }
      `}</style>
    </div>
  );
}
