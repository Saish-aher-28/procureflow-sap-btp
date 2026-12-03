'use strict';

const { spawn } = require('node:child_process');
const path = require('node:path');
const { existsSync } = require('node:fs');
const { createServer } = require('node:net');

if (process.env.NODE_ENV === 'production' || process.env.VCAP_APPLICATION) {
  throw new Error('npm start is reserved for the local demonstration.');
}

const port = Number(process.env.PORT ?? 8080);
const supplierPort = Number(process.env.SUPPLIER_PORT ?? 8081);
if (
  ![port, supplierPort].every((value) => Number.isInteger(value) && value > 0 && value < 65536) ||
  port === supplierPort
)
  throw new Error('Select distinct valid application and supplier ports.');

const env = {
  ...process.env,
  NODE_ENV: 'development',
  HOST: '0.0.0.0',
  PORT: String(port),
  SUPPLIER_PORT: String(supplierPort),
};
const children = [];
let closing = false;

function stop(code) {
  if (closing) return;
  closing = true;
  process.exitCode = code;
  for (const child of children) child.kill('SIGTERM');
}

function start(args, childEnv = env) {
  const child = spawn(process.execPath, args, { env: childEnv, stdio: 'inherit' });
  children.push(child);
  child.on('error', (error) => {
    console.error(error.message);
    stop(1);
  });
  child.on('exit', (code) => stop(code || 1));
}

async function ready(url) {
  for (let attempt = 0; attempt < 80 && !closing; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1000) });
      if (response.ok && !closing) return;
    } catch {
      // The child process may still be starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('Readiness probe failed for ' + url);
}

function checkPort(port, host) {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(port, host, () => probe.close(resolve));
  });
}

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => stop(0));

async function main() {
  const cli = path.resolve('node_modules/.bin/cds-serve');
  if (!existsSync(cli))
    throw new Error('CAP dependencies are missing. Install the project dependencies first.');
  await checkPort(port, env.HOST);
  await checkPort(supplierPort, '127.0.0.1');
  start([path.resolve('mock-services/supplier-api/server.js')]);
  await ready('http://127.0.0.1:' + supplierPort + '/healthz');
  start(
    [cli],
    process.env.PERSIST_DB === '1'
      ? { ...env, cds_requires_db_credentials_url: 'procureflow.sqlite' }
      : { ...env, cds_requires_db_credentials_url: ':memory:' },
  );
  await ready('http://127.0.0.1:' + port + '/healthz');
  if (closing) return;
  console.log('ProcureFlow is ready at http://localhost:' + port + '/ui/');
  console.log(
    'Database: ' +
      (process.env.PERSIST_DB === '1' ? 'procureflow.sqlite' : 'seeded, in-memory SQLite'),
  );
  console.log('Open Cloud Shell Web Preview on port ' + port + '.');
}
main().catch((error) => {
  console.error(error.message);
  stop(1);
});
