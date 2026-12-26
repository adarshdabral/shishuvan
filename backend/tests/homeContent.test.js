import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_HOME_CONTENT } from '../src/config/defaultHomeContent.js';
import {
  homeContentSchema, isSafeImageUrl, isSafeLink,
} from '../src/services/homeContentService.js';

test('default homepage content passes strict schema validation', () => {
  const parsed = homeContentSchema.safeParse(DEFAULT_HOME_CONTENT);
  assert.equal(parsed.success, true, JSON.stringify(parsed.error?.issues));
});

test('URL guards block javascript:, data:, protocol-relative and traversal URLs', () => {
  for (const bad of ['javascript:alert(1)', 'data:text/html,<script>', '//evil.com', '/../secret', 'http://example.com/x.png']) {
    assert.equal(isSafeImageUrl(bad), false, `image should reject ${bad}`);
    assert.equal(isSafeLink(bad), false, `link should reject ${bad}`);
  }
  assert.equal(isSafeImageUrl('/images/ref/feat-2.png'), true);
  assert.equal(isSafeImageUrl('https://images.unsplash.com/photo.jpg'), true);
  assert.equal(isSafeLink('#growing'), true);
  assert.equal(isSafeLink('/shop?category=baby-clothing'), true);
  assert.equal(isSafeLink('https://wa.me/919999999999'), true);
  assert.equal(isSafeLink(''), true);
});

test('schema rejects unsafe CTAs, invalid hex tints, unknown keys and oversized arrays', () => {
  const clone = () => structuredClone(DEFAULT_HOME_CONTENT);

  const unsafe = clone();
  unsafe.hero.primaryCta.link = 'javascript:alert(1)';
  assert.equal(homeContentSchema.safeParse(unsafe).success, false);

  const badTint = clone();
  badTint.stages.items[0].tint = 'red';
  assert.equal(homeContentSchema.safeParse(badTint).success, false);

  const unknown = clone();
  unknown.unexpected = true;
  assert.equal(homeContentSchema.safeParse(unknown).success, false);

  const tooMany = clone();
  tooMany.marquee = Array.from({ length: 21 }, (_, i) => `word ${i}`);
  assert.equal(homeContentSchema.safeParse(tooMany).success, false);

  const badChapter = clone();
  badChapter.brandStory.chapters[0].num = '1';
  assert.equal(homeContentSchema.safeParse(badChapter).success, false);
});
