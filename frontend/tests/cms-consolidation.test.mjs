import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);

test('CMS navigation consolidates homepage sections and logo management', async () => {
  const cms = await readFile(new URL('src/app/admin/cms/page.tsx', root), 'utf8');
  const shell = await readFile(new URL('src/components/AdminShell.tsx', root), 'utf8');

  assert.match(cms, /Homepage Sections/);
  assert.match(cms, /Logo Management/);
  assert.match(cms, /CTA Links Guide/);
  assert.doesNotMatch(shell, /href:\s*['"]\/admin\/home['"]/);
});

test('CTA guide documents real route patterns and dynamic slugs', async () => {
  const cms = await readFile(new URL('src/app/admin/cms/page.tsx', root), 'utf8');

  for (const route of ['/shop', '/cart', '/account', '/login', '/register', '/checkout', '/product/[slug]', '/shop?category=', '/shop?ageGroup=']) {
    assert.ok(cms.includes(route), `CTA guide should include ${route}`);
  }
  assert.doesNotMatch(cms, /\/collections\b/);
});
