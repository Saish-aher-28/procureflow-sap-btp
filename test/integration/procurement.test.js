'use strict';

const { createServer } = require('node:http');
const { supplierServer } = require('../../mock-services/supplier-api/server');
const { request } = require('../support/memory-http');
const cds = require('@sap/cds');
const accounts = require('../../package.json').cds.requires.auth['[test]'].users;
const inProcess = process.env.PROCUREFLOW_IN_PROCESS_TESTS === '1';
const server = supplierServer();
const networkFetch = global.fetch;
let supplierURL;
let external;
let appServer;
let baseURL;

beforeAll(async () => {
  external = server.listeners('request')[0];
  if (inProcess) {
    supplierURL = 'http://127.0.0.1:8081';
    process.env.SUPPLIER_PORT = '8081';
    global.fetch = (input, options) => {
      const url = new URL(input);
      if (url.origin === supplierURL)
        return request(
          server,
          url.pathname + url.search,
          options?.method,
          undefined,
          options?.headers,
        );
      return networkFetch(input, options);
    };
    const app = require('express')();
    app.listen = () => createServer(app);
    appServer = await require('../../server')({ app, in_memory: true });
    baseURL = 'http://localhost';
  } else {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    process.env.SUPPLIER_PORT = String(server.address().port);
    supplierURL = 'http://127.0.0.1:' + process.env.SUPPLIER_PORT;
    appServer = await require('../../server')({ port: 0, in_memory: true });
    if (!appServer.listening)
      await new Promise((resolve, reject) => {
        appServer.once('listening', resolve).once('error', reject);
      });
    baseURL = 'http://127.0.0.1:' + appServer.address().port;
  }
});
afterAll(async () => {
  global.fetch = networkFetch;
  for (const instance of [server, appServer]) {
    if (instance?.listening) await new Promise((resolve) => instance.close(resolve));
  }
  await cds.db?.disconnect();
});

const id = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const read = (workspace, key) =>
  '/odata/v4/' + workspace + '/Requests' + (key ? '(' + key + ')' : '');
const auth = (login) => ({
  Authorization: 'Basic ' + Buffer.from(login + ':' + accounts[login].password).toString('base64'),
});

async function http(login, path, { method = 'GET', data, headers = {} } = {}) {
  const url = new URL(path, baseURL);
  const requestHeaders = {
    ...(login ? auth(login) : {}),
    ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
    ...headers,
  };
  const response = inProcess
    ? await request(appServer, url.pathname + url.search, method, data, requestHeaders)
    : await fetch(url, {
        method,
        headers: requestHeaders,
        body: data === undefined ? undefined : JSON.stringify(data),
        redirect: 'manual',
      });
  const text = await response.text();
  let body = text;
  if (response.headers.get('content-type')?.includes('json') && text) body = JSON.parse(text);
  return { status: response.status, body, headers: response.headers };
}

const fields = (product, extra = {}) => ({
  productID: id(product),
  quantity: 1,
  businessJustification: 'Project delivery',
  priority: 'NORMAL',
  ...extra,
});
const post = (login, path, data = {}) => http(login, path, { method: 'POST', data });

async function draft(product = 22, owner = 'asha') {
  const result = await post(owner, '/odata/v4/employee/createDraft', fields(product));
  expect(result.status).toBe(200);
  return result.body.value;
}

function act(workspace, login, key, action, data) {
  const service = workspace[0].toUpperCase() + workspace.slice(1) + 'Service';
  return post(login, read(workspace, key) + '/' + service + '.' + action, data);
}

test('serves launchpad, metadata and OData filtering, search, sorting, pagination', async () => {
  expect((await http(null, '/ui/')).status).toBe(200);
  expect((await http('asha', '/odata/v4/employee/$metadata')).body).toContain('submitRequest');
  const result = await http(
    'asha',
    read('employee') +
      '?$filter=status%20eq%20%27DRAFT%27&$search=PR-DEMO&$orderby=requestNumber&$top=1',
  );
  expect(result.status).toBe(200);
  expect(result.body.value.map((row) => row.ID)).toEqual([id(35)]);
});

test('rejects unauthenticated and cross-role reads', async () => {
  expect((await http(null, read('employee'))).status).toBe(401);
  expect((await http('asha', read('finance'))).status).toBe(403);
});

test('cannot read or mutate another employee request through actions or navigation', async () => {
  const key = await draft();
  expect((await http('ravi', read('employee', key))).status).toBe(404);
  expect((await act('employee', 'ravi', key, 'submitRequest')).status).toBe(404);
  const history = await http(
    'ravi',
    '/odata/v4/employee/History?$filter=purchaseRequest_ID eq ' + id(32),
  );
  expect(history.body.value).toEqual([]);
});

test('creates and edits a draft with server prices and rejects stale edits and generic CRUD', async () => {
  const key = await draft(21);
  let current = await http('asha', read('employee', key));
  expect(Number(current.body.totalAmount)).toBeCloseTo(9999.99);
  const edit = { ...fields(21, { quantity: 3 }), requestID: key, version: current.body.version };
  expect((await post('asha', '/odata/v4/employee/editDraft', edit)).status).toBe(200);
  current = await http('asha', read('employee', key));
  expect(Number(current.body.totalAmount)).toBeCloseTo(29999.97);
  expect((await post('asha', '/odata/v4/employee/editDraft', edit)).status).toBe(409);
  expect([403, 405]).toContain(
    (
      await http('asha', read('employee', key), {
        method: 'PATCH',
        data: { status: 'APPROVED', totalAmount: 0, employee_ID: id(2) },
      })
    ).status,
  );
});

test.each([
  ['quantity zero', { quantity: 0 }],
  ['quantity above maximum', { quantity: 1001 }],
  ['fractional quantity', { quantity: 1.5 }],
  ['unknown product', { productID: id(999) }],
  ['unknown supplier', { supplierID: id(999) }],
  ['blank justification', { businessJustification: '   ' }],
  ['missing justification', { businessJustification: undefined }],
])('validates draft input: %s', async (_name, patch) => {
  expect((await post('asha', '/odata/v4/employee/createDraft', fields(22, patch))).status).toBe(
    400,
  );
});

test.each([
  [21, 'APPROVED', null],
  [22, 'PENDING_MANAGER', 'APPROVED'],
  [23, 'PENDING_MANAGER', 'APPROVED'],
  [24, 'PENDING_MANAGER', 'PENDING_FINANCE'],
])('applies approval limits for catalog boundary product %s', async (product, first, second) => {
  const key = await draft(product);
  const submitted = await act('employee', 'asha', key, 'submitRequest');
  expect(submitted.body.status).toBe(first);
  expect(submitted.body.workflowInstanceId).toBe('local-' + key);
  expect((await act('employee', 'asha', key, 'submitRequest')).status).toBe(409);
  if (second) {
    expect((await act('manager', 'arjun', key, 'approveRequest')).status).toBe(404);
    expect((await act('finance', 'tara', key, 'approveRequest')).status).toBe(404);
    expect(
      (await act('manager', 'meera', key, 'approveRequest', { comments: 'Confirmed' })).body.status,
    ).toBe(second);
  }
  if (second === 'PENDING_FINANCE') {
    expect((await act('finance', 'tara', key, 'approveRequest')).body.status).toBe('APPROVED');
  }
  const details = await http('asha', read('employee', key) + '?$expand=history');
  const expected = second === 'PENDING_FINANCE' ? 3 : second ? 2 : 1;
  expect(details.body.history).toHaveLength(expected);
});

test.each(['manager', 'finance'])(
  '%s rejection requires a reason and records it',
  async (workspace) => {
    const key = await draft(24);
    await act('employee', 'asha', key, 'submitRequest');
    const login = workspace === 'manager' ? 'meera' : 'tara';
    if (workspace === 'finance') await act('manager', 'meera', key, 'approveRequest');
    expect((await act(workspace, login, key, 'rejectRequest', { comments: ' ' })).status).toBe(400);
    const rejected = await act(workspace, login, key, 'rejectRequest', {
      comments: 'Budget frozen',
    });
    expect(rejected.body).toMatchObject({ status: 'REJECTED', rejectionReason: 'Budget frozen' });
    expect((await act(workspace, login, key, 'approveRequest')).status).toBe(409);
  },
);

test('cancels open requests and denies further transitions', async () => {
  const key = await draft();
  await act('employee', 'asha', key, 'submitRequest');
  expect((await act('employee', 'asha', key, 'cancelRequest')).body.status).toBe('CANCELLED');
  expect((await act('employee', 'asha', key, 'cancelRequest')).status).toBe(409);
  expect((await act('manager', 'meera', key, 'approveRequest')).status).toBe(409);
});

test('accepts exactly one concurrent approval and records exactly one decision', async () => {
  const key = await draft();
  await act('employee', 'asha', key, 'submitRequest');
  const results = await Promise.all([
    act('manager', 'meera', key, 'approveRequest'),
    act('manager', 'meera', key, 'approveRequest'),
  ]);
  expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
  const details = await http('asha', read('employee', key) + '?$expand=history');
  expect(details.body.history.filter((row) => row.decision === 'APPROVE')).toHaveLength(1);
});

test('synchronizes a supplier and keeps a stable ID across repeated syncs', async () => {
  expect((await fetch(supplierURL + '/healthz')).ok).toBe(true);
  const action = '/odata/v4/catalog/synchronizeSupplier';
  const first = await post('dev', action, { supplierCode: 'SUP-NEW' });
  expect(first.body.supplierName).toBe('Eastgrove Business Services');
  expect((await post('dev', action, { supplierCode: 'SUP-NEW' })).body.ID).toBe(first.body.ID);
  expect((await post('asha', action, { supplierCode: 'SUP-NEW' })).status).toBe(403);
  expect((await post('dev', action, { supplierCode: 'SUP-INVALID' })).status).toBe(404);
});

test('sanitizes upstream supplier errors and retries a failed GET once', async () => {
  let attempts = 0;
  server.removeListener('request', external);
  server.on('request', (_req, res) => {
    attempts++;
    res.writeHead(503).end('internal vendor diagnostics');
  });
  try {
    const error = await post('dev', '/odata/v4/catalog/synchronizeSupplier', {
      supplierCode: 'SUP-NEW',
    });
    expect(error.status).toBe(502);
    expect(JSON.stringify(error.body)).not.toContain('internal vendor diagnostics');
    expect(attempts).toBe(2);
  } finally {
    server.removeAllListeners('request');
    server.on('request', external);
  }
});

test('supports validated catalog CRUD', async () => {
  const route = '/odata/v4/catalog/Suppliers';
  const invalid = await post('dev', route, { supplierCode: 'bad code', supplierName: 'Invalid' });
  expect(invalid.status).toBe(400);
  const created = await post('dev', route, {
    supplierCode: 'SUP-TEST',
    supplierName: 'Test Vendor',
  });
  expect(created.status).toBe(201);
  const entity = route + '(' + created.body.ID + ')';
  expect((await http('dev', entity)).body.supplierName).toBe('Test Vendor');
  expect(
    (await http('dev', entity, { method: 'PATCH', data: { supplierName: 'Updated Vendor' } }))
      .status,
  ).toBeLessThan(300);
  expect((await http('dev', entity, { method: 'DELETE' })).status).toBe(204);
});

test('dashboard summary changes after automatic approval and matches departmental totals', async () => {
  const base = '/odata/v4/dashboard/';
  const before = (await http('dev', base + 'summary()')).body;
  const key = await draft(21);
  await act('employee', 'asha', key, 'submitRequest');
  const after = (await http('dev', base + 'summary()')).body;
  expect(after.total).toBe(before.total + 1);
  expect(after.approved).toBe(before.approved + 1);
  expect(Number(after.approvedExpenditure) - Number(before.approvedExpenditure)).toBeCloseTo(
    9999.99,
  );
  const result = await http('dev', base + 'Expenditure');
  expect(result.body.value.reduce((sum, row) => sum + Number(row.total), 0)).toBeCloseTo(
    Number(after.approvedExpenditure),
  );
});

const catalog = '/odata/v4/catalog/';
const personal = '/odata/v4/personal/';
function patchCatalog(entity, ID, data) {
  return http('dev', catalog + entity + '(' + ID + ')', { method: 'PATCH', data });
}

test.each([
  ['Products', id(21)],
  ['Suppliers', id(11)],
])('rejects draft submission when its %s master record is inactive', async (entity, ID) => {
  const key = await draft(21);
  expect((await patchCatalog(entity, ID, { active: false })).status).toBe(200);
  try {
    expect((await act('employee', 'asha', key, 'submitRequest')).status).toBe(400);
    expect((await http('asha', read('employee', key))).body.status).toBe('DRAFT');
  } finally {
    await patchCatalog(entity, ID, { active: true });
  }
});

test('keeps a draft price snapshot until the employee confirms the current price and version', async () => {
  const key = await draft(21);
  const initial = (await http('asha', read('employee', key))).body;
  expect((await patchCatalog('Products', id(21), { unitPrice: 10000 })).status).toBe(200);
  try {
    expect((await act('employee', 'asha', key, 'submitRequest')).status).toBe(409);
    expect(
      (
        await post('asha', '/odata/v4/employee/editDraft', {
          ...fields(21),
          requestID: key,
          version: initial.version,
        })
      ).status,
    ).toBe(200);
    const current = (await http('asha', read('employee', key))).body;
    expect(Number(current.unitPrice)).toBe(9999.99);
    expect(
      (
        await act('employee', 'asha', key, 'submitRequest', {
          version: initial.version,
          confirmedUnitPrice: 10000,
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await act('employee', 'asha', key, 'submitRequest', {
          version: current.version,
          confirmedUnitPrice: 10000,
        })
      ).body,
    ).toMatchObject({ status: 'PENDING_MANAGER' });
  } finally {
    await patchCatalog('Products', id(21), { unitPrice: 9999.99 });
  }
});

test('returns safe catalog validation errors and protects referenced records', async () => {
  const data = {
    productCode: 'T-CASE',
    productName: 'Test product',
    unitPrice: 100,
    supplier_ID: id(11),
  };
  const invalid = await post('dev', catalog + 'Products', data);
  expect(invalid.status).toBe(400);
  expect(invalid.body.error.message).toMatch(/category/i);
  expect(JSON.stringify(invalid.body)).not.toMatch(/SQLITE|procureflow_Products/);
  for (const fields of [{ unitPrice: 0 }, { supplier_ID: id(999) }, { productName: ' ' }]) {
    expect(
      (await post('dev', catalog + 'Products', { ...data, category: 'Test', ...fields })).status,
    ).toBe(400);
  }
  expect(
    (await http('dev', catalog + 'Products(' + id(21) + ')', { method: 'DELETE' })).status,
  ).toBe(409);
});

test('rotates and invalidates demonstration cookies and rejects cross-origin mutation', async () => {
  const route = '/demo/session';
  const login = (name, password, cookie) =>
    http(null, route, {
      method: 'POST',
      data: { login: name, password },
      headers: cookie ? { Cookie: cookie, 'Sec-Fetch-Site': 'same-origin' } : {},
    });
  const first = await login('asha', accounts.asha.password);
  if (first.status !== 204) throw new Error(String(first.body));
  expect(first.status).toBe(204);
  const cookie = first.headers.getSetCookie().at(-1).split(';')[0];
  expect((await http(null, route, { headers: { Cookie: cookie } })).body.role).toBe('Employee');
  expect(
    (await http(null, '/ui/finance/index.html', { headers: { Cookie: cookie } })).headers.get(
      'location',
    ),
  ).toBe('/ui/denied.html');
  expect(
    (
      await http(null, route, {
        method: 'DELETE',
        headers: { Cookie: cookie, 'Sec-Fetch-Site': 'cross-site' },
      })
    ).status,
  ).toBe(403);
  expect((await login('ravi', 'invalid', cookie)).status).toBe(401);
  expect((await http(null, route, { headers: { Cookie: cookie } })).status).toBe(401);
  const latest = (await login('dev', accounts.dev.password)).headers
    .getSetCookie()
    .at(-1)
    .split(';')[0];
  expect(
    (
      await http(null, route, {
        method: 'DELETE',
        headers: { Cookie: latest, 'Sec-Fetch-Site': 'same-origin' },
      })
    ).status,
  ).toBe(204);
  expect((await http(null, route, { headers: { Cookie: latest } })).status).toBe(401);
});

test('isolates notifications and creates only one delivery for duplicate submission', async () => {
  const key = await draft();
  await act('employee', 'asha', key, 'submitRequest');
  await act('employee', 'asha', key, 'submitRequest');
  const path = personal + 'Notifications?$filter=requestID eq ' + key;
  const employee = await http('asha', path);
  expect(employee.status).toBe(200);
  expect(employee.body.value).toHaveLength(1);
  expect((await http('ravi', path)).body.value).toHaveLength(0);
  expect((await http('meera', path)).body.value[0].kind).toBe('MANAGER_TASK');
  const notificationID = employee.body.value[0].ID;
  await post('ravi', personal + 'markRead', { notificationID });
  expect((await http('asha', path)).body.value[0].readAt).toBeNull();
  await post('asha', personal + 'markRead', { notificationID });
  expect((await http('asha', path)).body.value[0].readAt).toBeTruthy();
});

test('orders history chronologically and limits the actor to a display name', async () => {
  const key = await draft(24);
  await act('employee', 'asha', key, 'submitRequest');
  await act('manager', 'meera', key, 'approveRequest');
  await act('finance', 'tara', key, 'approveRequest');
  const { body } = await http('asha', read('employee', key) + '/history');
  expect(body.value.map(({ actorName }) => actorName)).toEqual([
    'Asha Rao',
    'Meera Das',
    'Tara Roy',
  ]);
  expect(body.value.map(({ timestamp }) => timestamp)).toEqual(
    body.value.map(({ timestamp }) => timestamp).sort(),
  );
  expect(body.value[0]).not.toHaveProperty('approver_ID');
});

test('queries filtered analytics and restricts both monitors to administrators', async () => {
  const section = (name) =>
    "/odata/v4/dashboard/report(section='" +
    name +
    "',department='Engineering',fromDate=null,toDate=null,status='APPROVED')";
  const metrics = await http('dev', section('metrics'));
  expect(metrics.status).toBe(200);
  expect(metrics.body.metrics.total).toBe(metrics.body.metrics.approved);
  expect(metrics.body.metrics.pendingManager).toBe(0);
  const spend = await http('dev', section('spend'));
  expect(spend.body.rows.every((row) => row.department === 'Engineering')).toBe(true);
  expect(spend.body.rows.reduce((total, row) => total + Number(row.amount), 0)).toBeCloseTo(
    Number(metrics.body.metrics.approvedExpenditure),
  );
  expect((await http('asha', section('metrics'))).status).toBe(403);
  for (const path of ['IntegrationExecutions', 'WorkflowJobs']) {
    expect((await http('asha', catalog + path)).status).toBe(403);
    expect((await http('dev', catalog + path)).body.value.length).toBeGreaterThan(0);
  }
});

test('records supplier retry metadata and prevents reusing the same retry key', async () => {
  server.removeListener('request', external);
  server.on('request', (_req, res) => res.writeHead(503).end('private upstream payload'));
  try {
    await post('dev', catalog + 'synchronizeSupplier', { supplierCode: 'SUP-NEW' });
  } finally {
    server.removeAllListeners('request');
    server.on('request', external);
  }
  const query =
    catalog +
    "IntegrationExecutions?$filter=outcome eq 'FAILED' and responseStatus eq 502" +
    '&$orderby=startedAt desc&$top=1';
  const failed = (await http('dev', query)).body.value[0];
  expect(failed.retryCount).toBe(1);
  expect(JSON.stringify(failed)).not.toContain('private upstream payload');
  expect(
    (await post('dev', catalog + 'retrySupplierSync', { executionID: failed.ID })).status,
  ).toBe(200);
  expect(
    (await post('dev', catalog + 'retrySupplierSync', { executionID: failed.ID })).status,
  ).toBe(409);
});

test('cloud outbox skips cancelled starts and automatically quarantines interrupted sends', async () => {
  const { createDispatcher } = require('../../srv/workflows/providers');
  const { WorkflowStarts } = cds.entities('procureflow');
  const cancelled = await draft();
  const interrupted = await draft();
  await act('employee', 'asha', cancelled, 'cancelRequest');
  await cds.db.run(
    INSERT.into(WorkflowStarts).entries([
      { requestID: cancelled, state: 'QUEUED', context: '{}', updatedAt: new Date().toISOString() },
      {
        requestID: interrupted,
        state: 'SENDING',
        context: '{}',
        updatedAt: '2020-01-01T00:00:00.000Z',
      },
    ]),
  );
  const start = jest.fn();
  const dispatch = createDispatcher(cds, { start });
  await dispatch();
  expect(start).not.toHaveBeenCalled();
  expect((await cds.db.run(SELECT.one.from(WorkflowStarts, cancelled))).state).toBe('SKIPPED');
  expect((await cds.db.run(SELECT.one.from(WorkflowStarts, interrupted))).state).toBe('REVIEW');
});

test('mocked BPA contract starts once and reconciles terminal CAP state', async () => {
  const { cloudWorkflow, createDispatcher } = require('../../srv/workflows/providers');
  const { WorkflowStarts, PurchaseRequests } = cds.entities('procureflow');
  const ID = await draft(24);
  await act('employee', 'asha', ID, 'submitRequest');
  await cds.db.run(UPDATE(PurchaseRequests, ID).set({ workflowInstanceId: null }));
  await cds.db.run(
    UPDATE(WorkflowStarts, ID).set({ state: 'QUEUED', context: JSON.stringify({ requestID: ID }) }),
  );
  const priorFetch = global.fetch;
  const calls = [];
  global.fetch = async (input, options) => {
    const url = new URL(input);
    if (url.hostname !== 'workflow.example') return priorFetch(input, options);
    if (url.pathname === '/token')
      return Response.json({ access_token: 'fictional', expires_in: 120 });
    if (!options.method) return Response.json({ id: 'instance-demo', status: 'RUNNING' });
    calls.push({ method: options.method, path: url.pathname, body: JSON.parse(options.body) });
    return options.method === 'POST'
      ? Response.json({ id: 'instance-demo' })
      : new Response(null, { status: 204 });
  };
  try {
    const provider = cloudWorkflow({
      BPA_START_URL: 'https://workflow.example/workflow/rest/v1/workflow-instances',
      BPA_DEFINITION_ID: 'fixture',
      BPA_TOKEN_URL: 'https://workflow.example/token',
      BPA_CLIENT_ID: 'fixture',
      BPA_CLIENT_SECRET: 'fixture',
    });
    const run = createDispatcher(cds, provider);
    await run();
    await run();
    expect(calls).toHaveLength(1);
    await expect(provider.read('instance-demo')).resolves.toBe('RUNNING');
    await expect(provider.read('instance-demo')).resolves.toBe('RUNNING');
    expect(calls[0].body).toEqual({ definitionId: 'fixture', context: { requestID: ID } });
    expect((await cds.db.run(SELECT.one.from(PurchaseRequests, ID))).workflowInstanceId).toBe(
      'instance-demo',
    );
    await cds.db.run(UPDATE(WorkflowStarts, ID).set({ state: 'CANCEL_QUEUED' }));
    await run();
    await run();
    expect(calls).toHaveLength(2);
    expect(calls[1]).toMatchObject({
      method: 'PATCH',
      path: '/workflow/rest/v1/workflow-instances/instance-demo',
      body: { status: 'CANCELED' },
    });
  } finally {
    global.fetch = priorFetch;
  }
});

test.each(['DRAFT', 'PENDING_FINANCE'])('cancels requests during %s', async (stage) => {
  const key = await draft(24);
  if (stage === 'PENDING_FINANCE') {
    await act('employee', 'asha', key, 'submitRequest');
    await act('manager', 'meera', key, 'approveRequest');
  }
  const cancelled = await act('employee', 'asha', key, 'cancelRequest', {
    comments: 'Cancelled in test',
  });
  expect(cancelled.body.status).toBe('CANCELLED');
  const { body } = await http('asha', read('employee', key) + '/history');
  expect(body.value.at(-1)).toMatchObject({
    newStatus: 'CANCELLED',
    comments: 'Cancelled in test',
  });
  if (stage === 'PENDING_FINANCE')
    expect((await act('finance', 'tara', key, 'approveRequest')).status).toBe(409);
});

test('retries a pre-send OAuth failure without sending duplicate BPA starts', async () => {
  const { cloudWorkflow, createDispatcher } = require('../../srv/workflows/providers');
  const { WorkflowStarts } = cds.entities('procureflow');
  const ID = await draft();
  await act('employee', 'asha', ID, 'submitRequest');
  await cds.db.run(
    UPDATE(WorkflowStarts, ID).set({ state: 'QUEUED', context: JSON.stringify({ requestID: ID }) }),
  );
  const previousFetch = global.fetch;
  let authentication = 0;
  let posts = 0;
  global.fetch = async (input, options) => {
    const url = new URL(input);
    if (url.hostname !== 'workflow.example') return previousFetch(input, options);
    if (url.pathname === '/token') {
      authentication += 1;
      return authentication === 1
        ? new Response(null, { status: 503 })
        : Response.json({ access_token: 'fictional', expires_in: 120 });
    }
    posts += 1;
    return Response.json({ id: 'instance-safe-retry' });
  };
  try {
    const provider = cloudWorkflow({
      BPA_START_URL: 'https://workflow.example/workflow/rest/v1/workflow-instances',
      BPA_DEFINITION_ID: 'fixture',
      BPA_TOKEN_URL: 'https://workflow.example/token',
      BPA_CLIENT_ID: 'fixture',
      BPA_CLIENT_SECRET: 'fixture',
    });
    const run = createDispatcher(cds, provider);
    await run();
    await run();
    expect(posts).toBe(0);
    const scheduled = await cds.db.run(SELECT.one.from(WorkflowStarts, ID));
    expect(scheduled).toMatchObject({ state: 'QUEUED', retryCount: 1 });
    await cds.db.run(UPDATE(WorkflowStarts, ID).set({ nextAttemptAt: '2020-01-01T00:00:00.000Z' }));
    await run();
    await run();
    expect(posts).toBe(1);
  } finally {
    global.fetch = previousFetch;
  }
});

test('serves the active demonstration catalog with valid suppliers through the employee API', async () => {
  const path = '/odata/v4/employee/';
  const response = await http('asha', path + 'Products?$expand=supplier($select=supplierName)');
  expect(response.status).toBe(200);
  expect(response.body.value.length).toBeGreaterThanOrEqual(15);
  const suppliers = await http('asha', path + 'Suppliers');
  expect(suppliers.body.value.length).toBeGreaterThanOrEqual(5);
  const available = new Set(suppliers.body.value.map(({ ID }) => ID));
  for (const row of response.body.value) {
    expect(row.active).toBe(true);
    expect(row.supplier.supplierName).toBeTruthy();
    expect(available.has(row.supplier_ID)).toBe(true);
  }
});

test('filters inbox projections by both approval stage and reviewer authorization', async () => {
  const key = await draft(24);
  await act('employee', 'asha', key, 'submitRequest');
  const query = '?$filter=ID eq ' + key;
  const find = async (login, role, queue) => {
    const result = await http(login, '/odata/v4/' + role + '/' + queue + 'Requests' + query);
    expect(result.status).toBe(200);
    return result.body.value;
  };
  expect(await find('meera', 'manager', 'Pending')).toHaveLength(1);
  expect(await find('arjun', 'manager', 'Pending')).toHaveLength(0);
  expect(await find('tara', 'finance', 'Pending')).toHaveLength(0);
  await act('manager', 'meera', key, 'approveRequest');
  expect(await find('meera', 'manager', 'Pending')).toHaveLength(0);
  expect(await find('meera', 'manager', 'Completed')).toHaveLength(1);
  expect(await find('tara', 'finance', 'Pending')).toHaveLength(1);
  await act('finance', 'tara', key, 'approveRequest');
  expect(await find('tara', 'finance', 'Completed')).toHaveLength(1);
});

test('loads dashboard analytics with no filters applied', async () => {
  for (const section of ['metrics', 'spend', 'pending']) {
    const report = await http(
      'dev',
      "/odata/v4/dashboard/report(section='" +
        section +
        "',department=null,fromDate=null,toDate=null,status=null)",
    );
    expect(report.status).toBe(200);
    if (section === 'metrics') expect(report.body.metrics.total).toBeGreaterThan(0);
    else expect(report.body.rows.length).toBeGreaterThan(0);
  }
});
