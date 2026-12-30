import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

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
    }, { mode: 'local', dir });
    assert.equal(url, '/uploads/1712345678900-a1b2c3.webp');
    assert.equal(await fs.readFile(filePath, 'utf8'), 'local-image');
    assert.equal(await fs.readFile(path.join(dir, '1712345678900-a1b2c3.webp'), 'utf8'), 'local-image');
    const leftovers = (await fs.readdir(dir)).filter(f => f.endsWith('.tmp'));
    assert.equal(leftovers.length, 0);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('production requires and defaults to Cloudflare R2 media storage', async () => {
  const backendDir = path.resolve(import.meta.dirname, '..');
  const baseEnv = {
    PATH: process.env.PATH,
    NODE_ENV: 'production',
    MONGODB_URI: 'mongodb://db.example.test/shishuvan',
    CLIENT_URL: 'https://shop.example.test',
    JWT_ACCESS_SECRET: randomBytes(32).toString('hex'),
    JWT_REFRESH_SECRET: randomBytes(32).toString('hex'),
    // Explicitly blank so dotenv.config() cannot load real local .env credentials.
    R2_ACCOUNT_ID: '',
    R2_ACCESS_KEY_ID: '',
    R2_SECRET_ACCESS_KEY: '',
    R2_BUCKET_NAME: '',
    R2_PUBLIC_BASE_URL: '',
  };
  const probe = "import('./src/config/env.js').then(({env})=>console.log(JSON.stringify({mediaStorage:env.mediaStorage,publicBase:env.r2PublicBaseUrl})))";
  const missing = spawnSync(process.execPath, ['--input-type=module', '-e', probe], { cwd: backendDir, env: baseEnv, encoding: 'utf8' });
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /Missing required R2 media environment/);

  const r2Env = {
    ...baseEnv,
    R2_ACCOUNT_ID: 'account123',
    R2_ACCESS_KEY_ID: 'access123',
    R2_SECRET_ACCESS_KEY: 'secret123',
    R2_BUCKET_NAME: 'shishuvan-media',
    R2_PUBLIC_BASE_URL: 'https://media.shishuvan.test',
  };
  const ok = spawnSync(process.execPath, ['--input-type=module', '-e', probe], { cwd: backendDir, env: r2Env, encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.deepEqual(JSON.parse(ok.stdout.toString().trim()), {
    mediaStorage: 'r2', publicBase: 'https://media.shishuvan.test',
  });

  const local = spawnSync(process.execPath, ['--input-type=module', '-e', probe], {
    cwd: backendDir, env: { ...baseEnv, NODE_ENV: 'development', MEDIA_STORAGE: 'local' }, encoding: 'utf8',
  });
  assert.equal(local.status, 0, local.stderr);
  assert.equal(JSON.parse(local.stdout.toString().trim()).mediaStorage, 'local');
});

test('durable local storage creates its target directory and fsyncs files atomically', async () => {
  const parent = await fs.mkdtemp(path.join(os.tmpdir(), 'shishuvan-durable-media-'));
  const targetDir = path.join(parent, 'nested', 'uploads');
  const src = path.join(parent, 'source.png');
  await fs.writeFile(src, Buffer.from('persistent-bytes'));
  try {
    const url = await mediaStorage.uploadMediaFile({
      path: src, filename: 'durable.png', mimetype: 'image/png', size: 16,
    }, { mode: 'local', dir: targetDir });
    assert.equal(url, '/uploads/durable.png');
    assert.equal(await fs.readFile(path.join(targetDir, 'durable.png'), 'utf8'), 'persistent-bytes');
    assert.equal((await fs.readdir(targetDir)).length, 1);
  } finally {
    await fs.rm(parent, { recursive: true, force: true });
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

test('R2 deletion targets only owned upload URLs and treats missing objects as idempotent', async () => {
  const commands = [];
  const storage = {
    mode: 'r2',
    bucket: 'store-media',
    publicBaseUrl: 'https://media.example.test',
    client: { send: async command => { commands.push(command.input); return {}; } },
  };
  assert.equal(await mediaStorage.deleteMediaFile('https://media.example.test/uploads/photo.png', storage), true);
  assert.equal(commands[0].Bucket, 'store-media');
  assert.equal(commands[0].Key, 'uploads/photo.png');

  assert.equal(await mediaStorage.deleteMediaFile('/uploads/photo.png', storage), true);
  assert.equal(commands[1].Key, 'uploads/photo.png');
  assert.equal(await mediaStorage.deleteMediaFile('https://other.example.test/uploads/photo.png', storage), false);
  assert.equal(await mediaStorage.deleteMediaFile('/uploads/%2e%2e/secret.png', storage), false);
  assert.equal(commands.length, 2);
});

test('legacy relative R2 references also remove local copies after remote deletion', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'shishuvan-r2-legacy-delete-'));
  const filename = 'legacy-image.png';
  const localFile = path.join(dir, filename);
  await fs.writeFile(localFile, Buffer.from('legacy'));
  const commands = [];
  try {
    const storage = {
      mode: 'r2',
      bucket: 'store-media',
      publicBaseUrl: 'https://media.example.test',
      dir,
      client: { send: async command => { commands.push(command.input); return {}; } },
    };
    assert.equal(await mediaStorage.deleteMediaFile(`/uploads/${filename}`, storage), true);
    await assert.rejects(fs.access(localFile), { code: 'ENOENT' });
    assert.equal(commands[0].Key, `uploads/${filename}`);
    await mediaStorage.deleteMediaFile(`/uploads/${filename}`, storage);
    assert.equal(commands.length, 2);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('R2 deletion failures are not swallowed', async () => {
  const storage = {
    mode: 'r2',
    bucket: 'store-media',
    publicBaseUrl: 'https://media.example.test',
    client: { send: async () => { throw new Error('simulated R2 denial'); } },
  };
  await assert.rejects(
    mediaStorage.deleteMediaFile('https://media.example.test/uploads/photo.png', storage),
    /simulated R2 denial/
  );
});
