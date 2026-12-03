'use strict';

const path = require('node:path');
const { expect, test } = require('@playwright/test');
const users = require('../../package.json').cds.requires.auth['[development]'].users;

async function login(page, account) {
  await page.goto('/ui/');
  const profile = page.locator('#identity');
  await expect(
    profile
      .filter({ visible: true })
      .or(page.getByLabel('Account').filter({ visible: true }))
      .first(),
  ).toBeVisible();
  if (await profile.isVisible()) {
    await profile.click();
    await page.getByRole('button', { name: 'Sign out' }).click();
  }
  await page.getByLabel('Account').fill(account);
  await page.getByLabel('Password').fill(users[account].password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(profile).toContainText(users[account].roles[0]);
}

async function capture(page, testInfo, name) {
  const folder = process.env.PROCUREFLOW_SCREENSHOT_DIR;
  const file = folder ? path.resolve(folder, name + '.png') : testInfo.outputPath(name + '.png');
  await page.screenshot({ path: file, fullPage: true, animations: 'disabled' });
  await testInfo.attach(name, { path: file, contentType: 'image/png' });
}

test('local login validation, reload, access denial, keyboard logout and responsive launchpad', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/ui/');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await capture(page, info, 'login');
  await page.getByLabel('Account').fill('asha');
  await page.getByLabel('Password').fill('incorrect');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('#login-status')).toContainText('Sign-in failed');
  await login(page, 'asha');
  await page.reload();
  await expect(page.getByRole('link', { name: 'My Purchase Requests' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Manage Products' })).toHaveCount(0);
  await page.goto('/ui/finance/index.html');
  await expect(page.getByRole('heading', { name: 'Workspace access denied' })).toBeVisible();
  await page.getByRole('link', { name: 'Return to launchpad' }).click();
  const identity = page.locator('#identity');
  await identity.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Sign out' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.goto('/ui/employee/index.html');
  await expect(page).toHaveURL(/login=required/);
});

test('employee launchpad, request list, draft validation and notifications', async ({
  page,
}, info) => {
  await login(page, 'asha');
  await capture(page, info, 'employee-launchpad');
  await page.getByRole('link', { name: 'My Purchase Requests' }).click();
  await expect(page.getByRole('gridcell', { name: 'PR-DEMO-35' })).toBeVisible();
  await capture(page, info, 'employee-request-list');
  await page
    .getByRole('row')
    .filter({ hasText: 'PR-DEMO-35' })
    .getByRole('img', { name: 'Navigation' })
    .click();
  await expect(page.getByRole('button', { name: 'Edit draft', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Edit draft', exact: true }).click();
  await expect(page).toHaveURL(/draft=/);
  await expect(
    page.getByRole('textbox', { name: 'Business justification', exact: true }),
  ).not.toHaveValue('');
  await capture(page, info, 'purchase-request-editor');
  await page.getByRole('textbox', { name: 'Business justification', exact: true }).fill('');
  await page.getByRole('button', { name: 'Update draft' }).click();
  await expect(page.getByText('Enter a business justification.').first()).toBeVisible();
  await page
    .getByRole('textbox', { name: 'Business justification', exact: true })
    .fill('Browser isolated draft update');
  await page.getByRole('button', { name: 'Update draft' }).click();
  await expect(page.getByText('Draft saved. PR-DEMO-35', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'ProcureFlow launchpad' }).click();
  await page
    .getByRole('navigation', { name: 'Workspaces' })
    .getByRole('link', { name: 'Notifications' })
    .click();
  await expect(page.getByRole('button', { name: 'Mark all as read' })).toBeVisible();
  await capture(page, info, 'notifications');
});

for (const [account, tile, image, seed] of [
  ['meera', 'My Inbox', 'manager-inbox', 'PR-DEMO-32'],
  ['tara', 'Finance Inbox', 'finance-inbox', 'PR-DEMO-33'],
]) {
  test(tile + ' displays pending requests', async ({ page }, info) => {
    await login(page, account);
    await page.getByRole('link', { name: tile, exact: true }).click();
    await expect(page.getByRole('gridcell', { name: seed })).toBeVisible();
    await capture(page, info, image);
  });
}

test('administrator navigates catalog, monitors and filtered dashboard', async ({ page }, info) => {
  await login(page, 'dev');
  await capture(page, info, 'admin-launchpad');
  for (const [tile, content, name] of [
    ['Manage Products', 'Create product', 'product-administration'],
    ['Manage Suppliers', 'Synchronize supplier', 'supplier-administration'],
    ['Integration Monitor', 'Refresh', 'integration-monitor'],
    ['Workflow Monitor', 'Refresh', 'workflow-monitor'],
    ['Management Dashboard', 'Refresh dashboard', 'dashboard'],
  ]) {
    await page.getByRole('link', { name: tile, exact: true }).click();
    await expect(page.getByRole('button', { name: content, exact: true })).toBeVisible();
    if (name === 'supplier-administration') {
      await page.getByRole('button', { name: content, exact: true }).click();
      await page.getByRole('dialog').getByLabel('Supplier code').fill('SUP-NEW');
      await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
    if (name === 'integration-monitor')
      await expect(page.getByText('SUP-NEW', { exact: true })).toBeVisible();
    if (name === 'dashboard') {
      await expect(page.getByText('Approved expenditure by department')).toBeVisible();
      await page.getByRole('button', { name: /Pending manager/i }).click();
      await expect(page.getByText('Pending approval queue', { exact: true })).toBeVisible();
    }
    await capture(page, info, name);
    await page.getByRole('link', { name: 'ProcureFlow launchpad' }).click();
  }
});

async function odata(page, route, method = 'GET', data) {
  return page.evaluate(
    async ({ route, method, data }) => {
      const response = await fetch('/odata/v4/' + route, {
        method,
        ...(data === undefined
          ? {}
          : {
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(data),
            }),
      });
      return { status: response.status, body: await response.json().catch(() => null) };
    },
    { route, method, data },
  );
}

const id = (value) => '00000000-0000-4000-8000-' + String(value).padStart(12, '0');
const draftFields = (product) => ({
  productID: id(product),
  quantity: 1,
  priority: 'NORMAL',
  businessJustification: 'Isolated browser run',
});
function action(page, scope, key, name, data = {}) {
  const service = scope[0].toUpperCase() + scope.slice(1) + 'Service';
  return odata(page, scope + '/Requests(' + key + ')/' + service + '.' + name, 'POST', data);
}

for (const [name, product, review, final] of [
  ['automatically approves a request', 21, 'none', 'APPROVED'],
  ['manager rejects a request', 24, 'manager', 'REJECTED'],
  ['finance rejects a request', 24, 'finance', 'REJECTED'],
  ['cancels a draft', 24, 'draft', 'CANCELLED'],
  ['cancels during manager review', 24, 'managerCancel', 'CANCELLED'],
  ['cancels during finance review', 24, 'financeCancel', 'CANCELLED'],
]) {
  test(name + ' and verifies the history', async ({ page }) => {
    await login(page, 'asha');
    const created = await odata(page, 'employee/createDraft', 'POST', draftFields(product));
    expect(created.status).toBe(200);
    const key = created.body.value;
    if (review !== 'draft')
      expect((await action(page, 'employee', key, 'submitRequest')).status).toBe(200);
    if (review === 'manager' || review === 'finance' || review === 'financeCancel') {
      await login(page, 'meera');
      if (review === 'manager') {
        expect(
          (await action(page, 'manager', key, 'rejectRequest', { comments: ' ' })).status,
        ).toBe(400);
        expect(
          (await action(page, 'manager', key, 'rejectRequest', { comments: 'Budget declined' }))
            .status,
        ).toBe(200);
      } else {
        expect((await action(page, 'manager', key, 'approveRequest')).status).toBe(200);
      }
    }
    if (review === 'finance') {
      await login(page, 'tara');
      expect((await action(page, 'finance', key, 'rejectRequest', { comments: ' ' })).status).toBe(
        400,
      );
      expect(
        (await action(page, 'finance', key, 'rejectRequest', { comments: 'Budget declined' }))
          .status,
      ).toBe(200);
    }
    if (['manager', 'finance', 'financeCancel'].includes(review)) await login(page, 'asha');
    if (final === 'CANCELLED')
      expect(
        (await action(page, 'employee', key, 'cancelRequest', { comments: 'No longer needed' }))
          .status,
      ).toBe(200);
    const history = await odata(page, 'employee/Requests(' + key + ')/history');
    expect(history.body.value.at(-1).newStatus).toBe(final);
    const times = history.body.value.map(({ timestamp }) => timestamp);
    expect(times).toEqual([...times].sort());
    await page.goto('/ui/employee/index.html#/Requests(' + key + ')');
    await expect(
      page
        .getByText({ APPROVED: 'Approved', REJECTED: 'Rejected', CANCELLED: 'Cancelled' }[final], {
          exact: true,
        })
        .first(),
    ).toBeVisible();
  });
}

test('invalidates ineligible drafts and confirms revised prices with current versions', async ({
  page,
}) => {
  await login(page, 'asha');
  const {
    body: { value: key },
  } = await odata(page, 'employee/createDraft', 'POST', draftFields(21));
  await login(page, 'dev');
  const catalog = (entity, key) => 'catalog/' + entity + '(' + key + ')';
  const product = catalog('Products', id(21));
  const supplier = catalog('Suppliers', id(11));
  for (const path of [product, supplier]) {
    expect((await odata(page, path, 'PATCH', { active: false })).status).toBe(200);
    await login(page, 'asha');
    expect((await action(page, 'employee', key, 'submitRequest')).status).toBe(400);
    await login(page, 'dev');
    expect((await odata(page, path, 'PATCH', { active: true })).status).toBe(200);
  }
  expect((await odata(page, product, 'PATCH', { unitPrice: 10000 })).status).toBe(200);
  try {
    await login(page, 'asha');
    const { body: row } = await odata(page, 'employee/Requests(' + key + ')');
    expect((await action(page, 'employee', key, 'submitRequest')).status).toBe(409);
    expect(
      (
        await action(page, 'employee', key, 'submitRequest', {
          version: row.version - 1,
          confirmedUnitPrice: 10000,
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await action(page, 'employee', key, 'submitRequest', {
          version: row.version,
          confirmedUnitPrice: 10000,
        })
      ).body.status,
    ).toBe('PENDING_MANAGER');
  } finally {
    await login(page, 'dev');
    await odata(page, product, 'PATCH', { unitPrice: 9999.99 });
  }
});

test('catalog administrator creates, edits and deactivates linked master data', async ({
  page,
}) => {
  await login(page, 'dev');
  await page.getByRole('link', { name: 'Manage Suppliers' }).click();
  await page.getByRole('button', { name: 'Create supplier' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Supplier code').fill('SUP-BROWSER');
  await dialog.getByLabel('Supplier name').fill('Browser catalog supplier');
  await dialog.getByLabel('Email').fill('orders@browser.example');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('link', { name: 'ProcureFlow launchpad' }).click();
  await page.getByRole('link', { name: 'Manage Products' }).click();
  await page.getByRole('button', { name: 'Create product' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Product code').fill('P-BROWSER');
  await dialog.getByLabel('Product name').fill('Browser catalog product');
  await dialog.getByLabel('Category').fill('Hardware');
  await dialog.getByLabel('Unit price (INR)').fill('1500.00');
  const supplier = dialog.getByRole('combobox', { name: 'Supplier', exact: true });
  await supplier.fill('Browser catalog supplier');
  await supplier.press('ArrowDown');
  await supplier.press('Enter');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);
  const product = (await odata(page, "catalog/Products?$filter=productCode eq 'P-BROWSER'")).body
    .value[0];
  await page.goto('/ui/products/index.html#/Products(' + product.ID + ')');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Description').fill('Updated in Playwright');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Updated in Playwright')).toBeVisible();
  await page.getByRole('button', { name: 'Activate / deactivate' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'OK' }).click();
  await expect
    .poll(async () => (await odata(page, 'catalog/Products(' + product.ID + ')')).body.active)
    .toBe(false);
});

test('catalog failure is visible and retry reloads real product data', async ({ page }) => {
  await login(page, 'asha');
  const endpoint = '**/odata/v4/employee/Products?*';
  const unavailable = (route) =>
    route.fulfill({ status: 503, json: { error: { message: 'Unavailable' } } });
  await page.route(endpoint, unavailable);
  await page.getByRole('link', { name: 'Create Purchase Request' }).click();
  await expect(page.getByText(/Could not load the product catalog/)).toBeVisible();
  const product = page.getByRole('combobox', { name: 'Product', exact: true });
  await expect(product).toBeDisabled();
  await page.unroute(endpoint, unavailable);
  await page.getByRole('button', { name: 'Reload catalog' }).click();
  await expect(product).toBeEnabled();
  await product.press('F4');
  await expect(page.getByText('Engineering laptop', { exact: true }).first()).toBeVisible();
});

test('manager approves a manager-only request and rejects another through the object page', async ({
  page,
}) => {
  test.setTimeout(120000);
  await login(page, 'asha');
  const requests = [];
  for (const product of [22, 23]) {
    const result = await odata(page, 'employee/createDraft', 'POST', draftFields(product));
    expect(result.status).toBe(200);
    const key = result.body.value;
    expect((await action(page, 'employee', key, 'submitRequest')).status).toBe(200);
    requests.push(key);
  }
  await login(page, 'meera');
  for (const [index, key] of requests.entries()) {
    const decision = index ? 'Reject' : 'Approve';
    await page.goto('/ui/manager/index.html#/Requests(' + key + ')');
    await page.getByRole('button', { name: decision, exact: true }).click();
    const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog'));
    await expect(dialog).toBeVisible();
    if (index) await dialog.getByRole('textbox').fill('Budget reserved for a different project');
    await dialog.getByRole('button', { name: new RegExp('^(OK|' + decision + ')$') }).click();
    await expect(
      page.getByText(index ? 'Rejected' : 'Approved', { exact: true }).first(),
    ).toBeVisible();
  }
  await login(page, 'asha');
  await page.goto('/ui/employee/index.html#/Requests(' + requests[1] + ')');
  await expect(
    page.getByText('Budget reserved for a different project', { exact: true }).first(),
  ).toBeVisible();
  const result = await odata(page, 'employee/createDraft', 'POST', draftFields(21));
  await page.goto('/ui/employee/index.html#/Requests(' + result.body.value + ')');
  await page.getByRole('button', { name: 'Cancel request', exact: true }).click();
  const cancel = page.getByRole('dialog').or(page.getByRole('alertdialog'));
  await cancel.getByRole('button', { name: /^(OK|Cancel request)$/i }).click();
  await expect(page.getByText('Cancelled', { exact: true }).first()).toBeVisible();
});
