'use client';
import { Icon } from '@/components/ui';

export type Specification = { key: string; value: string };

export function SpecificationsEditor({ specifications, onChange }: {
  specifications: Specification[];
  onChange: (specs: Specification[]) => void;
}) {
  const update = (index: number, patch: Partial<Specification>) => {
    onChange(specifications.map((s, i) => i === index ? { ...s, ...patch } : s));
  };
  return (
    <div className="admin-editor">
      <div className="panel-head" style={{ marginBottom: 10 }}>
        <div>
          <p className="eyebrow">Product details</p>
          <h3 style={{ marginTop: 4 }}>Specifications</h3>
          <p className="muted" style={{ fontSize: '.8rem' }}>Key–value pairs shown in the product’s Specifications tab.</p>
        </div>
        <button type="button" className="btn btn-outline btn-sm"
          onClick={() => onChange([...specifications, { key: '', value: '' }])}>
          <Icon name="plus" size={14} /> Add specification
        </button>
      </div>
      {specifications.length === 0 ? (
        <p className="muted" style={{ fontSize: '.84rem' }}>No specifications yet.</p>
      ) : (
        <div className="admin-stack" style={{ gap: 8 }}>
          {specifications.map((s, index) => (
            <div key={index} className="spec-row">
              <input className="input" aria-label={`Specification ${index + 1} name`} placeholder="e.g. Material"
                value={s.key} onChange={e => update(index, { key: e.target.value })} />
              <input className="input" aria-label={`Specification ${index + 1} value`} placeholder="e.g. 100% GOTS cotton"
                value={s.value} onChange={e => update(index, { value: e.target.value })} />
              <button type="button" className="btn btn-outline btn-sm" aria-label={`Remove specification ${index + 1}`}
                onClick={() => onChange(specifications.filter((_, i) => i !== index))}><Icon name="trash" size={15} /></button>
            </div>
          ))}
        </div>
      )}
      <style jsx>{`
        .spec-row { display: grid; grid-template-columns: minmax(120px, 1fr) minmax(160px, 2fr) auto; gap: 8px; align-items: center; }
        @media (max-width: 600px) { .spec-row { grid-template-columns: 1fr; } }
      `}</style>
    </div>
  );
}
