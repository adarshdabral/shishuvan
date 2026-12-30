'use client';
import { useState } from 'react';

export const FALLBACK_PRODUCT_IMAGE = '/images/ref/prod-muslin.webp';

// Renders a catalogue/media image with a durable local fallback so a missing
// or expired upload URL never shows a broken-image icon to shoppers.
export function ProductImage({ src, alt, fallback = FALLBACK_PRODUCT_IMAGE, ...rest }: {
  src?: string | null;
  alt: string;
  fallback?: string;
} & React.ImgHTMLAttributes<HTMLImageElement>) {
  const [current, setCurrent] = useState(src || fallback);
  const [triedFallback, setTriedFallback] = useState(false);
  const effective = current || fallback;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      {...rest}
      src={effective}
      alt={alt}
      onError={(e) => {
        if (!triedFallback && effective !== fallback) {
          setTriedFallback(true);
          setCurrent(fallback);
        } else if (effective !== fallback) {
          setCurrent(fallback);
        }
        rest.onError?.(e);
      }}
    />
  );
}
