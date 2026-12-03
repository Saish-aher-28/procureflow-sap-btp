'use strict';

const { createServer } = require('node:http');
const suppliers = require('./suppliers.json');

function supplierServer() {
  return createServer((req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    const match = /^\/suppliers\/([A-Z0-9-]{2,20})$/.exec(pathname);
    const data = match && Object.hasOwn(suppliers, match[1]) ? suppliers[match[1]] : null;
    const body = pathname === '/healthz' ? { status: 'ok' } : data;
    res.setHeader('Content-Type', 'application/json');
    res.statusCode = req.method !== 'GET' ? 405 : body ? 200 : 404;
    res.end(JSON.stringify(res.statusCode === 200 ? body : { error: 'Resource unavailable' }));
  });
}

if (require.main === module) {
  supplierServer().listen(Number(process.env.SUPPLIER_PORT ?? 8081), '127.0.0.1');
}

module.exports = { supplierServer };
