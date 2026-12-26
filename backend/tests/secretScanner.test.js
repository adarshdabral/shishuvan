import test from 'node:test';
import assert from 'node:assert/strict';
import { scanFiles } from '../scripts/scanSecrets.js';

const accessKey = ['JWT', 'ACCESS', 'SECRET'].join('_');

test('allows .env.example while blocking active env files and private keys', () => {
  const privateKeyHeader = ['-----BEGIN', 'PRIVATE KEY-----'].join(' ');
  const findings = scanFiles([
    { path: 'backend/.env.example', contents: `${accessKey}=change-this-access-secret-in-production` },
    { path: 'backend/.env', contents: '' },
    { path: 'frontend/.env.local', contents: '' },
    { path: 'keys/service.pem', contents: '' },
    { path: 'notes/key.txt', contents: privateKeyHeader },
  ]);

  assert.deepEqual(findings.map(({ path, rule }) => [path, rule]), [
    ['backend/.env', 'environment-file'],
    ['frontend/.env.local', 'environment-file'],
    ['keys/service.pem', 'private-key-file'],
    ['notes/key.txt', 'private-key-material'],
  ]);
});

test('detects literal credentials in .env.example without printing values', () => {
  const findings = scanFiles([{
    path: 'backend/.env.example',
    contents: `${accessKey}=${'x'.repeat(48)}`,
  }]);

  assert.deepEqual(findings, [{
    path: 'backend/.env.example',
    line: 1,
    rule: 'credential-assignment',
  }]);
});

test('allows runtime-generated test secrets', () => {
  const findings = scanFiles([{
    path: 'backend/scripts/startE2EStack.js',
    contents: `process.env.${accessKey} = randomBytes(32).toString('hex');`,
  }]);

  assert.deepEqual(findings, []);
});

test('detects hardcoded fallback credentials', () => {
  const findings = scanFiles([{
    path: 'backend/scripts/startE2EStack.js',
    contents: `process.env.${accessKey} = process.env.${accessKey} || '${'x'.repeat(48)}';`,
  }]);

  assert.deepEqual(findings.map(({ rule }) => rule), ['credential-assignment']);
});

test('allows multiple documented secret placeholders on one line', () => {
  const findings = scanFiles([{
    path: 'README.md',
    contents: `${accessKey}=<long random value> and JWT_REFRESH_SECRET=<different long random value>`,
  }]);

  assert.deepEqual(findings, []);
});
