import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateApiBaseUrl, validateBackendOrigin } from '../src/lib/apiConfig.mjs';

test('browser API base stays on the same-origin proxy path', () => {
  assert.equal(validateApiBaseUrl(undefined), '/api');
  assert.equal(validateApiBaseUrl('/api'), '/api');
  assert.equal(validateApiBaseUrl('/api/'), '/api');
});

test('browser API base rejects comma-separated URLs, whitespace, and absolute origins', () => {
  for (const value of [
    '/api,https://shishuvan.onrender.com',
    '/api , https://shishuvan.onrender.com',
    '/ api',
    'http://localhost:5001/api',
    'https://shishuvan.onrender.com/api/extra',
  ]) {
    assert.throws(() => validateApiBaseUrl(value), /NEXT_PUBLIC_API_URL/);
  }
});

test('backend origin accepts local and production origins and normalizes a trailing slash', () => {
  assert.equal(validateBackendOrigin(undefined), 'http://localhost:5001');
  assert.equal(validateBackendOrigin('http://localhost:5001'), 'http://localhost:5001');
  assert.equal(validateBackendOrigin('https://shishuvan.onrender.com/', true), 'https://shishuvan.onrender.com');
});

test('backend origin rejects URL lists, whitespace, malformed origins, and insecure production origins', () => {
  for (const value of [
    'http://localhost:5001,https://shishuvan.onrender.com',
    'http://localhost:5001 ',
    'https://shishuvan.onrender.com/api',
    'https://user:pass@shishuvan.onrender.com',
    'not-an-origin',
  ]) {
    assert.throws(() => validateBackendOrigin(value), /BACKEND_ORIGIN/);
  }
  assert.throws(() => validateBackendOrigin('http://localhost:5001', true), /HTTPS in production/);
});

test('Next rewrites target the configured backend origin', async () => {
  const previousApiUrl = process.env.NEXT_PUBLIC_API_URL;
  const previousBackendOrigin = process.env.BACKEND_ORIGIN;
  const previousNodeEnv = process.env.NODE_ENV;
  const previousVercel = process.env.VERCEL;

  process.env.NEXT_PUBLIC_API_URL = '/api';
  process.env.BACKEND_ORIGIN = 'http://localhost:5001/';
  process.env.NODE_ENV = 'production';
  delete process.env.VERCEL;

  try {
    const { default: config } = await import(`../next.config.mjs?valid-rewrite=${Date.now()}`);
    const rewrites = await config.rewrites();
    assert.deepEqual(rewrites, [
      { source: '/api/:path*', destination: 'http://localhost:5001/api/:path*' },
      { source: '/uploads/:path*', destination: 'http://localhost:5001/uploads/:path*' },
    ]);
  } finally {
    if (previousApiUrl === undefined) delete process.env.NEXT_PUBLIC_API_URL;
    else process.env.NEXT_PUBLIC_API_URL = previousApiUrl;
    if (previousBackendOrigin === undefined) delete process.env.BACKEND_ORIGIN;
    else process.env.BACKEND_ORIGIN = previousBackendOrigin;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previousVercel;
  }
});

test('Vercel builds reject non-HTTPS backend origins', async () => {
  const previousApiUrl = process.env.NEXT_PUBLIC_API_URL;
  const previousBackendOrigin = process.env.BACKEND_ORIGIN;
  const previousVercel = process.env.VERCEL;

  process.env.NEXT_PUBLIC_API_URL = '/api';
  process.env.BACKEND_ORIGIN = 'http://localhost:5001';
  process.env.VERCEL = '1';

  try {
    await assert.rejects(
      import(`../next.config.mjs?insecure-vercel-origin=${Date.now()}`),
      /HTTPS in production/
    );
  } finally {
    if (previousApiUrl === undefined) delete process.env.NEXT_PUBLIC_API_URL;
    else process.env.NEXT_PUBLIC_API_URL = previousApiUrl;
    if (previousBackendOrigin === undefined) delete process.env.BACKEND_ORIGIN;
    else process.env.BACKEND_ORIGIN = previousBackendOrigin;
    if (previousVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previousVercel;
  }
});

test('Vercel rewrites proxy to the configured HTTPS backend origin', async () => {
  const previousApiUrl = process.env.NEXT_PUBLIC_API_URL;
  const previousBackendOrigin = process.env.BACKEND_ORIGIN;
  const previousVercel = process.env.VERCEL;

  process.env.NEXT_PUBLIC_API_URL = '/api';
  process.env.BACKEND_ORIGIN = 'https://shishuvan.onrender.com';
  process.env.VERCEL = '1';

  try {
    const { default: config } = await import(`../next.config.mjs?vercel-rewrite=${Date.now()}`);
    const rewrites = await config.rewrites();
    assert.equal(rewrites[0].destination, 'https://shishuvan.onrender.com/api/:path*');
    assert.equal(rewrites[1].destination, 'https://shishuvan.onrender.com/uploads/:path*');
  } finally {
    if (previousApiUrl === undefined) delete process.env.NEXT_PUBLIC_API_URL;
    else process.env.NEXT_PUBLIC_API_URL = previousApiUrl;
    if (previousBackendOrigin === undefined) delete process.env.BACKEND_ORIGIN;
    else process.env.BACKEND_ORIGIN = previousBackendOrigin;
    if (previousVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previousVercel;
  }
});

test('Next configuration rejects a comma-separated browser API URL', async () => {
  const previousApiUrl = process.env.NEXT_PUBLIC_API_URL;
  const previousBackendOrigin = process.env.BACKEND_ORIGIN;

  process.env.NEXT_PUBLIC_API_URL = '/api,https://shishuvan.onrender.com';
  process.env.BACKEND_ORIGIN = 'http://localhost:5001';

  try {
    await assert.rejects(
      import(`../next.config.mjs?invalid-api-url=${Date.now()}`),
      /NEXT_PUBLIC_API_URL/
    );
  } finally {
    if (previousApiUrl === undefined) delete process.env.NEXT_PUBLIC_API_URL;
    else process.env.NEXT_PUBLIC_API_URL = previousApiUrl;
    if (previousBackendOrigin === undefined) delete process.env.BACKEND_ORIGIN;
    else process.env.BACKEND_ORIGIN = previousBackendOrigin;
  }
});
