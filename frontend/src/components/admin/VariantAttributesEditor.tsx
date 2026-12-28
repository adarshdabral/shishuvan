'use client';

type Attribute = { key: string; value: string };

export function VariantAttributesEditor({
  attributes,
  onChange,
}: {
  attributes: Attribute[];
  onChange: (attributes: Attribute[]) => void;
}) {
  const update = (index: number, patch: Partial<Attribute>) => {
    onChange(attributes.map((attribute, current) => current === index ? { ...attribute, ...patch } : attribute));
  };

  return (
    <div>
      <span className="label">Variant attributes</span>
      {attributes.map((attribute, index) => (
        <div key={index} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
          <input
            className="input"
            aria-label={`Attribute ${index + 1} name`}
            value={attribute.key}
            onChange={event => update(index, { key: event.target.value })}
            placeholder="e.g. Color"
          />
          <input
            className="input"
            aria-label={`Attribute ${index + 1} value`}
            value={attribute.value}
            onChange={event => update(index, { value: event.target.value })}
            placeholder="e.g. Lavender"
          />
          <button
            type="button"
            className="btn btn-outline btn-sm"
            aria-label={`Remove attribute ${index + 1}`}
            onClick={() => onChange(attributes.filter((_, current) => current !== index))}
          >
            Remove
          </button>
        </div>
      ))}
      <button
        type="button"
        className="btn btn-outline btn-sm"
        onClick={() => onChange([...attributes, { key: '', value: '' }])}
      >
        Add attribute
      </button>
    </div>
  );
}
