#!/usr/bin/env node
/**
 * Boots a self-contained local E2E stack:
 * - temporary mongod
 * - seeded test database
 * - backend API
 * - (frontend is started separately by Playwright webServer)
 *
 * Prints E2E_BACKEND_READY when the API is ready and keeps running.
 */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';

const DB_PORT = Number(process.env.E2E_DB_PORT || 27098);
const API_PORT = Number(process.env.E2E_API_PORT || 5001);
const DB_URI = process.env.MONGODB_URI || `mongodb://127.0.0.1:${DB_PORT}/shishuvan_e2e`;
const managedMongo = !process.env.MONGODB_URI;
const dbpath = managedMongo ? fs.mkdtempSync(path.join(os.tmpdir(), 'shishuvan-e2e-')) : null;

process.env.NODE_ENV = 'test';
process.env.PORT = String(API_PORT);
process.env.MONGODB_URI = DB_URI;
process.env.CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:3000';
process.env.JWT_ACCESS_SECRET = randomBytes(32).toString('hex');
process.env.JWT_REFRESH_SECRET = randomBytes(32).toString('hex');
process.env.COOKIE_SECURE = 'false';
// NODE_ENV=test activates the simulated payment adapter (no external API calls).
delete process.env.CASHFREE_ENABLED;

const sleep = ms => new Promise(r => setTimeout(r, ms));
let mongod;
if (managedMongo) {
  mongod = spawn('mongod', ['--dbpath', dbpath, '--port', String(DB_PORT), '--bind_ip', '127.0.0.1', '--quiet'], { stdio: 'inherit' });
}

async function waitForMongo() {
  for (let i = 0; i < 60; i++) {
    try {
      await mongoose.connect(DB_URI, { serverSelectionTimeoutMS: 500 });
      await mongoose.disconnect();
      return;
    } catch {
      await sleep(250);
    }
  }
  throw new Error('MongoDB did not become ready');
}

function cleanup() {
  if (mongod) try { mongod.kill('SIGTERM'); } catch {}
  if (dbpath) try { fs.rmSync(dbpath, { recursive: true, force: true }); } catch {}
}

process.on('SIGINT', () => { cleanup(); process.exit(0); });
process.on('SIGTERM', () => { cleanup(); process.exit(0); });
process.on('exit', cleanup);

await waitForMongo();

// Seed using the real seeder.
const { runSeed } = await import('../src/seed/seed.js');
await runSeed();

const { startServer } = await import('../src/server.js');
await startServer();
console.log('E2E_BACKEND_READY');

// keep process alive
setInterval(() => {}, 1 << 30);
