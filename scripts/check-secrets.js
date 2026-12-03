'use strict';

const { readdirSync, readFileSync } = require('node:fs');
const { join } = require('node:path');

const excluded = new Set([
  'node_modules',
  'gen',
  'dist',
  'coverage',
  'mta_archives',
  'playwright-report',
  'test-results',
]);
const sensitiveFile =
  /^(?:\.env(?!\.example$)|default-env\.json$|\.cdsrc-private\.|.*\.(?:pem|p12|key)$)/i;
const credential =
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\b(?:ghp_[A-Za-z\d]{36}|AKIA[A-Z\d]{16})\b/;
let failed = false;

function scan(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (
      entry.isSymbolicLink() ||
      excluded.has(entry.name) ||
      ['.git', '.aws', '.codex', '.agents', 'resources'].includes(entry.name)
    )
      continue;
    if (entry.isDirectory()) {
      scan(path);
    } else if (
      sensitiveFile.test(entry.name) ||
      (/\.(?:json|js|mjs|ya?ml|md|sh|txt)$/.test(path) &&
        credential.test(readFileSync(path, 'utf8')))
    ) {
      failed = true;
      console.error('Potential secret file or credential in ' + path);
    }
  }
}

scan('.');
if (failed) process.exitCode = 1;
else console.log('Secret scan passed.');
