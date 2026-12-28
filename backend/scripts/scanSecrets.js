import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const secretAssignment = /\b(?:RAZORPAY_KEY_SECRET|RAZORPAY_WEBHOOK_SECRET|JWT_ACCESS_SECRET|JWT_REFRESH_SECRET)\s*[:=]\s*/g;
const privateKeyHeader = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/i;

function assignedLiteral(value) {
  const trimmed = value.trim();
  const fallbackLiteral = trimmed.match(/\|\|\s*(['"])(.*?)\1/);
  const quotedLiteral = trimmed.match(/^(['"])(.*?)\1(?:\s*(?:#.*)?)?$/);
  const literal = fallbackLiteral?.[2] ?? quotedLiteral?.[2] ?? trimmed.split(/\s+#/, 1)[0].trim();

  if (literal.startsWith('<') && literal.includes('>')) return null;
  if (!literal || literal.startsWith('$') || /^(?:process\.env\b|randomBytes\(|crypto\.|secrets\.)/.test(literal)) return null;
  if (/^(?:change-this-(?:access|refresh)-secret-in-production|replace[-_ ]?me|your[-_ ].*|<[^>]+>)$/i.test(literal)) return null;
  return literal;
}

export function scanFiles(files) {
  const findings = [];

  for (const { path: filePath, contents } of files) {
    const normalizedPath = filePath.replaceAll('\\', '/');
    const filename = normalizedPath.slice(normalizedPath.lastIndexOf('/') + 1);
    if (filename === '.env' || (filename.startsWith('.env.') && filename !== '.env.example')) {
      findings.push({ path: filePath, rule: 'environment-file' });
    }
    if (/\.(?:pem|key)$/i.test(filename)) {
      findings.push({ path: filePath, rule: 'private-key-file' });
    }
    if (privateKeyHeader.test(contents)) {
      findings.push({ path: filePath, rule: 'private-key-material' });
    }

    for (const [index, line] of contents.split(/\r?\n/).entries()) {
      if (/^\s*(?:#|\/\/)/.test(line)) continue;
      const assignments = [...line.matchAll(secretAssignment)];
      for (const [assignmentIndex, match] of assignments.entries()) {
        const valueStart = match.index + match[0].length;
        const valueEnd = assignments[assignmentIndex + 1]?.index ?? line.length;
        const value = line.slice(valueStart, valueEnd).replace(/\s+and\s*$/i, '').trim();
        if (assignedLiteral(value)) {
          findings.push({ path: filePath, line: index + 1, rule: 'credential-assignment' });
        }
      }
    }
  }

  return findings;
}

function scanTrackedFiles() {
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  const trackedPaths = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' })
    .split('\0')
    .filter(Boolean);
  const files = trackedPaths
    .filter(filePath => fs.existsSync(path.join(root, filePath)))
    .map(filePath => ({
      path: filePath,
      contents: fs.readFileSync(path.join(root, filePath), 'utf8'),
    }));

  const findings = scanFiles(files);
  if (findings.length) {
    console.error('Secret scan failed:');
    for (const finding of findings) {
      console.error(`${finding.path}${finding.line ? `:${finding.line}` : ''}: ${finding.rule}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log(`Secret scan passed (${files.length} tracked files checked).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  scanTrackedFiles();
}
