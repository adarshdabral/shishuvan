import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

process.env.NODE_ENV = 'test';
const mediaStorage = await import('../src/services/mediaStorage.js').catch(() => ({}));

test('R2 media writes receive immutable metadata and return versioned public URLs', async () => {
  assert.equal(typeof mediaStorage.uploadMediaFile, 'function');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'shishuvan-media-test-'));
  const filePath = path.join(dir, 'image.png');
  await fs.writeFile(filePath, Buffer.from('valid-test-image'));
  const commands = [];
  const file = {
    path: filePath,
    filename: '1712345678900-a1b2c3.png',
    mimetype: 'image/png',
    size: 16,
  };
  try {
    const url = await mediaStorage.uploadMediaFile(file, {
      mode: 'r2',
      bucket: 'store-media',
      publicBaseUrl: 'https://media.example.test/',
      client: {
        send: async command => {
          for await (const _chunk of command.input.Body) {}
          commands.push(command.input);
        },
      },
    });
    assert.equal(url, 'https://media.example.test/uploads/1712345678900-a1b2c3.png');
    assert.equal(commands.length, 1);
    assert.equal(commands[0].Bucket, 'store-media');
    assert.equal(commands[0].Key, 'uploads/1712345678900-a1b2c3.png');
    assert.equal(commands[0].ContentType, 'image/png');
    assert.match(commands[0].CacheControl, /immutable/);
    await assert.rejects(fs.access(filePath), { code: 'ENOENT' });
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('local development media keeps its existing /uploads URL and file', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'shishuvan-local-media-test-'));
  const filePath = path.join(dir, 'image.webp');
  await fs.writeFile(filePath, Buffer.from('local-image'));
  try {
    const url = await mediaStorage.uploadMediaFile({
      path: filePath,
      filename: '1712345678900-a1b2c3.webp',
      mimetype: 'image/webp',
      size: 11,
    }, { mode: 'local' });
    assert.equal(url, '/uploads/1712345678900-a1b2c3.webp');
    assert.equal(await fs.readFile(filePath, 'utf8'), 'local-image');
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('legacy upload migration copies files to R2 without removing the originals', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'shishuvan-copy-media-test-'));
  const filePath = path.join(dir, 'legacy.png');
  await fs.writeFile(filePath, Buffer.from('legacy-image'));
  try {
    const url = await mediaStorage.copyMediaFileToR2({
      path: filePath,
      filename: 'legacy.png',
      mimetype: 'image/png',
      size: 12,
    }, {
      mode: 'r2',
      bucket: 'store-media',
      publicBaseUrl: 'https://media.example.test',
      client: { send: async command => { for await (const _chunk of command.input.Body) {} } },
    });
    assert.equal(url, 'https://media.example.test/uploads/legacy.png');
    assert.equal(await fs.readFile(filePath, 'utf8'), 'legacy-image');
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
