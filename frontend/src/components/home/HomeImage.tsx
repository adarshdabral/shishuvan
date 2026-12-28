'use client';

import { useState } from 'react';

export function HomeImage({ src, alt, className = '', loading = 'lazy', fetchPriority }: {
  src?: string | null;
  alt: string;
  className?: string;
  loading?: 'eager' | 'lazy';
  fetchPriority?: 'high' | 'low' | 'auto';
}) {
  const imageSrc = typeof src === 'string' ? src.trim() : '';
  const fallbackText = alt.trim() || 'Image unavailable';
  const [loadedSrc, setLoadedSrc] = useState('');
  const [failedSrc, setFailedSrc] = useState('');
  const loaded = !!imageSrc && loadedSrc === imageSrc;
  const failed = !!imageSrc && failedSrc === imageSrc;

  return (
    <div className={`cms-image-frame home-image-frame ${className}`} data-loaded={loaded}>
      {!loaded && <div className="cms-image-fallback home-image-fallback" role="img" aria-label={fallbackText}>{fallbackText}</div>}
      {imageSrc && !failed && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageSrc} alt={alt} loading={loading} fetchPriority={fetchPriority}
          data-loaded={loaded ? 'true' : 'false'} aria-hidden={!loaded}
          style={{ visibility: loaded ? 'visible' : 'hidden' }}
          onLoad={() => setLoadedSrc(imageSrc)}
          onError={() => setFailedSrc(imageSrc)} />
      )}
    </div>
  );
}
