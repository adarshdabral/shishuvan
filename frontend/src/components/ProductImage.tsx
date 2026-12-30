'use client';
import { useState } from 'react';

export const FALLBACK_PRODUCT_IMAGE = '/images/ref/prod-muslin.webp';

// Renders a catalogue/media image with a durable local fallback so a missing
// or expired upload URL never shows a broken-image icon to shoppers.
export function ProductImage({ src, alt, fallback = FALLBACK_PRODUCT_IMAGE, ...rest }: {
  src?: string | null;
  alt: string;
  fallback?: string | null;
} & React.ImgHTMLAttributes<HTMLImageElement>) {
  const requested = src || fallback || '';
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = failedSrc === requested;
  if (!requested || (failed && !fallback)) return null;
  const effective = failed ? fallback : requested;
  if (!effective) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      {...rest}
      src={effective}
      alt={alt}
      onError={(e) => {
        if (requested !== fallback) setFailedSrc(requested);
        rest.onError?.(e);
      }}
    />
  );
}
