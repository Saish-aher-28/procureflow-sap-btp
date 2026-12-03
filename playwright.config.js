'use strict';

const { defineConfig } = require('@playwright/test');
const port = process.env.PROCUREFLOW_TEST_PORT ?? '18090';
const supplierPort = process.env.PROCUREFLOW_TEST_SUPPLIER_PORT ?? '18091';
const baseURL = 'http://127.0.0.1:' + port;

module.exports = defineConfig({
  testDir: './test/e2e',
  timeout: 90000,
  expect: { timeout: 15000 },
  workers: 1,
  use: { baseURL, trace: 'retain-on-failure', actionTimeout: 20000 },
  webServer: {
    command: 'npm start',
    env: { PERSIST_DB: '0', PORT: port, SUPPLIER_PORT: supplierPort },
    url: baseURL + '/healthz',
    timeout: 30000,
    reuseExistingServer: false,
  },
});
