export function validateApiBaseUrl(value) {
  if (value === undefined) return '/api';
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error('NEXT_PUBLIC_API_URL must be /api for the same-origin proxy.');
  }
  if (/\s/.test(value)) {
    throw new Error('NEXT_PUBLIC_API_URL must not contain whitespace.');
  }
  if (value.includes(',')) {
    throw new Error('NEXT_PUBLIC_API_URL must be a single value, not a comma-separated URL list.');
  }
  if (value === '/api' || value === '/api/') return '/api';

  throw new Error('NEXT_PUBLIC_API_URL must be /api for the same-origin proxy; set the backend host in BACKEND_ORIGIN.');
}

export function validateBackendOrigin(value, isProduction = false) {
  const originValue = value === undefined && !isProduction ? 'http://localhost:5001' : value;

  if (typeof originValue !== 'string' || originValue.length === 0) {
    throw new Error('BACKEND_ORIGIN must be configured as the backend origin.');
  }
  if (/\s/.test(originValue)) {
    throw new Error('BACKEND_ORIGIN must not contain whitespace.');
  }
  if (originValue.includes(',')) {
    throw new Error('BACKEND_ORIGIN must be a single origin, not a comma-separated URL list.');
  }

  let parsedOrigin;
  try {
    parsedOrigin = new URL(originValue);
  } catch {
    throw new Error('BACKEND_ORIGIN must be a valid absolute HTTP(S) origin.');
  }

  if (
    !['http:', 'https:'].includes(parsedOrigin.protocol) ||
    !parsedOrigin.hostname ||
    parsedOrigin.username ||
    parsedOrigin.password ||
    parsedOrigin.pathname !== '/' ||
    parsedOrigin.search ||
    parsedOrigin.hash
  ) {
    throw new Error('BACKEND_ORIGIN must contain only an HTTP(S) origin, without credentials, path, query, or fragment.');
  }
  if (isProduction && parsedOrigin.protocol !== 'https:') {
    throw new Error('BACKEND_ORIGIN must use HTTPS in production.');
  }

  return parsedOrigin.origin;
}
