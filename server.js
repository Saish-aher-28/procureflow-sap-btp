'use strict';

const path = require('node:path');
const cds = require('@sap/cds');
const express = require('express');
const { installRequests } = require('./srv/handlers/requests');
const { installCatalog } = require('./srv/handlers/catalog');
const { installPersonal } = require('./srv/handlers/personal');
const { installDashboard } = require('./srv/handlers/dashboard');
const { supplierProvider } = require('./srv/integrations/suppliers');
const { localWorkflow, cloudWorkflow, startDispatcher } = require('./srv/workflows/providers');

const production =
  process.env.NODE_ENV === 'production' ||
  cds.env.profiles.includes('production') ||
  Boolean(process.env.VCAP_APPLICATION);
const workflow = production ? cloudWorkflow(process.env) : localWorkflow();
const supplier = supplierProvider(process.env, production);

cds.on('bootstrap', (app) => {
  if (production) {
    const { auth, db, destinations } = cds.env.requires;
    if (
      auth?.kind !== 'xsuaa' ||
      !auth.credentials?.clientid ||
      !auth.credentials?.url ||
      db?.kind !== 'hana' ||
      !db.credentials?.schema ||
      (process.env.SUPPLIER_DESTINATION && !destinations?.credentials)
    ) {
      throw new Error('Production requires XSUAA, HANA HDI and configured SAP service bindings');
    }
  }
  const ui = path.resolve(__dirname, 'app');
  const resources = path.join(ui, 'resources');
  app.use('/ui/resources', express.static(resources));
  if (!production) {
    app.head('/ui/resources/sap-ui-core.js', (_req, res) => res.status(204).end());
    const { installDemoSession } = require('./srv/security/demo-session');
    installDemoSession(app, express, cds.env.requires.auth.users);
    app.use('/ui', express.static(ui));
    app.get(
      /^\/ui\/(employee|manager|finance|products|suppliers)\/changes\/flexibility-bundle\.json$/,
      (_req, res) => res.json({ changes: [], compVariants: [] }),
    );
    app.get('/', (_req, res) => res.redirect('/ui/'));
  }
  app.get('/healthz', (_req, res) => res.json({ status: 'ok' }));
});

cds.on('serving', (service) => {
  for (const role of ['Employee', 'Manager', 'Finance']) {
    if (service.name === role + 'Service') installRequests(service, role, workflow);
  }
  if (service.name === 'CatalogService')
    installCatalog(
      service,
      supplier,
      !production ? 'LOCAL_HTTP' : process.env.SUPPLIER_DESTINATION ? 'DESTINATION' : 'OAUTH',
      workflow,
    );
  if (service.name === 'PersonalService') installPersonal(service, !production);
  if (service.name === 'DashboardService') installDashboard(service);
});

cds.on('served', () => startDispatcher(cds, workflow));

module.exports = cds.server;
