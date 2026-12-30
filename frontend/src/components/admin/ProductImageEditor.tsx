'use client';

import { useState } from 'react';
import Image from 'next/image';
import { uploadFilesWithProgress } from '@/lib/api';

export type ProductImage = {
  url: string;
  alt?: string;
  isPrimary?: boolean;
  sortOrder?: number;
};

type Props = {
  images: ProductImage[];
  altText: string;
  onChange: (images: ProductImage[]) => void;
  onBusyChange?: (busy: boolean) => void;
};

const MAX_IMAGES = 10;
const MAX_FILE_SIZE = 8 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);

function ordered(images: ProductImage[]) {
  return images.map((image, index) => ({
    ...image,
    isPrimary: index === 0,
    sortOrder: index,
  }));
}

function isUsableImageUrl(value: string) {
  if (/^\/uploads\/[A-Za-z0-9_%.-]+$/.test(value) && !value.includes('..')) return true;
  try {
    const protocol = new URL(value).protocol;
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

export function ProductImageEditor({ images, altText, onChange, onBusyChange }: Props) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');

  const setUploading = (value: boolean) => {
    setBusy(value);
    onBusyChange?.(value);
  };

  const uploadSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.currentTarget.files || []);
    event.currentTarget.value = '';
    if (!files.length) return;
    setError('');
    if (images.length + files.length > MAX_IMAGES) {
      setError(`A product can have up to ${MAX_IMAGES} images.`);
      return;
    }
    const invalid = files.find(file => !ALLOWED_TYPES.has(file.type) || file.size > MAX_FILE_SIZE || file.size === 0);
    if (invalid) {
      setError(`${invalid.name} is not a supported image or exceeds the 8 MB size limit.`);
      return;
    }

    setUploading(true);
    setProgress(0);
    try {
      const response = await uploadFilesWithProgress<{ files?: Array<{ url?: string; originalName?: string }> }>(
        '/admin/uploads/images', files, setProgress
      );
      if (!Array.isArray(response.files) || response.files.length !== files.length) {
        throw new Error('The server returned an invalid image upload response.');
      }
      const additions = response.files.map(file => {
        if (!file || typeof file.url !== 'string' || !isUsableImageUrl(file.url)) {
          throw new Error('The server returned an invalid image upload response.');
        }
        return { url: file.url, alt: file.originalName || altText };
      });
      onChange(ordered([...images, ...additions]));
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Image upload failed.');
    } finally {
      setUploading(false);
      setProgress(0);
    }
  };

  const addUrl = () => {
    const value = url.trim();
    if (!value) return;
    if (images.length >= MAX_IMAGES) {
      setError(`A product can have up to ${MAX_IMAGES} images.`);
      return;
    }
    if (!isUsableImageUrl(value)) {
      setError('Use an HTTP(S) image URL or a local /uploads/ image path.');
      return;
    }
    setError('');
    onChange(ordered([...images, { url: value, alt: altText }]));
    setUrl('');
  };

  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= images.length) return;
    const next = [...images];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(ordered(next));
  };

  return (
    <div>
      <p className="label">Product images</p>
      <div className="admin-toolbar" style={{ alignItems: 'center' }}>
        <label className="admin-upload">
          {busy ? `Uploading… ${progress}%` : 'Upload images'}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
            multiple
            aria-label="Upload product images"
            disabled={busy || images.length >= MAX_IMAGES}
            onChange={uploadSelected}
          />
        </label>
        <span className="muted">JPG, PNG, WebP, GIF or AVIF · 8 MB max each · {images.length}/{MAX_IMAGES}</span>
      </div>
      <div className="admin-toolbar" style={{ marginTop: 10 }}>
        <label className="sr-only" htmlFor="product-image-url">Add image URL</label>
        <input
          id="product-image-url"
          className="input"
          value={url}
          onChange={event => setUrl(event.target.value)}
          placeholder="https://... or /uploads/..."
          aria-label="Add image URL"
        />
        <button type="button" className="btn btn-outline" onClick={addUrl}>Add URL</button>
      </div>
      {error && <p className="notice notice--error" role="alert" style={{ marginTop: 10 }}>{error}</p>}
      {images.length > 0 ? (
        <ul className="product-image-grid" aria-label="Product image previews" style={{ listStyle: 'none', padding: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 12, marginTop: 14 }}>
          {images.map((image, index) => (
            <li key={`${image.url}-${index}`} style={{ border: '1px solid var(--line)', borderRadius: 12, padding: 10, minWidth: 0 }}>
              <Image src={image.url} alt={image.alt || altText} width={160} height={120} unoptimized style={{ width: '100%', height: 120, objectFit: 'cover', borderRadius: 8 }} />
              <p className="muted" style={{ overflowWrap: 'anywhere', fontSize: '.76rem', marginTop: 6 }}>{index === 0 ? 'Primary image' : `Image ${index + 1}`}</p>
              <div className="inline-actions" style={{ flexWrap: 'wrap', marginTop: 8 }}>
                {index > 0 && <button type="button" style={{ minHeight: 44, padding: '8px 10px' }} aria-label={`Move image ${index + 1} up`} disabled={busy} onClick={() => move(index, -1)}>Move up</button>}
                {index < images.length - 1 && <button type="button" style={{ minHeight: 44, padding: '8px 10px' }} aria-label={`Move image ${index + 1} down`} disabled={busy} onClick={() => move(index, 1)}>Move down</button>}
                {index > 0 && <button type="button" aria-label={`Set image ${index + 1} as primary`} disabled={busy} onClick={() => {
                  const next = [...images];
                  const [selected] = next.splice(index, 1);
                  onChange(ordered([selected, ...next]));
                }} style={{ minHeight: 44, padding: '8px 10px' }}>Make primary</button>}
                <button type="button" className="danger" style={{ minHeight: 44, padding: '8px 10px' }} aria-label={`Remove image ${index + 1}`} disabled={busy} onClick={() => onChange(ordered(images.filter((_, imageIndex) => imageIndex !== index)))}>Remove</button>
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="muted" style={{ marginTop: 10 }}>No images selected. The first image you add becomes the primary image.</p>}
    </div>
  );
}
