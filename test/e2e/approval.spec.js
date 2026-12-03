'use strict';

const { test, expect } = require('@playwright/test');
const path = require('node:path');
const credentials = require('../../package.json').cds.requires.auth['[development]'].users;

async function signIn(page, login) {
  await page.goto('/ui/');
  const profile = page.locator('#identity');
  const account = page.getByLabel('Account', { exact: true });
  await expect(profile.or(account).first()).toBeVisible();
  if (await profile.isVisible()) {
    await profile.click();
    await page.getByRole('button', { name: 'Sign out' }).click();
  }
  await account.fill(login);
  await page.getByLabel('Password', { exact: true }).fill(credentials[login].password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(profile).toContainText(credentials[login].roles[0]);
}

async function capture(page, info, name) {
  const directory = process.env.PROCUREFLOW_SCREENSHOT_DIR;
  const file = directory ? path.resolve(directory, name + '.png') : info.outputPath(name + '.png');
  await page.screenshot({ path: file, animations: 'disabled' });
}

async function navigateToRow(page, requestNumber) {
  const row = page.getByRole('row').filter({ hasText: requestNumber }).last();
  await expect(row).toBeVisible({ timeout: 25000 });
  const navigation = row.getByRole('img', { name: 'Navigation' });
  if (await navigation.isVisible()) await navigation.click();
  else await row.click();
}

async function objectAction(page, label) {
  const details = page.getByRole('main', { name: 'Object details' });
  const action = page.getByRole('button', { name: label, exact: true });
  const overflow = details.getByRole('button', { name: 'Additional Options' }).first();
  await expect(action.or(overflow).first()).toBeVisible();
  if (!(await action.isVisible())) await overflow.click();
  return action.click();
}

for (const device of ['desktop', 'mobile']) {
  test(
    'employee, manager and finance complete the laptop workflow on ' + device,
    async ({ page }, info) => {
      test.setTimeout(160000);
      const mobile = device === 'mobile';
      await page.setViewportSize(
        mobile ? { width: 390, height: 844 } : { width: 1440, height: 1050 },
      );
      const shot = (name) => capture(page, info, device + '-' + name);
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('response', (response) => {
        if (new URL(response.url()).pathname.startsWith('/odata/v4/') && response.status() >= 400)
          errors.push(response.status() + ' ' + response.url());
      });

      await page.goto('/ui/');
      await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
      await shot('login');
      await signIn(page, 'asha');
      await expect(page.getByRole('heading', { name: 'Recent requests' })).toBeVisible();
      await shot('employee-dashboard');
      await page.getByRole('link', { name: 'Create Purchase Request' }).click();

      const product = page.getByRole('combobox', { name: 'Product', exact: true });
      await expect(product).toBeEnabled();
      await product.press('F4');
      await expect(page.getByText('Engineering laptop', { exact: true }).first()).toBeVisible();
      await shot('product-dropdown');
      await page.getByText('Engineering laptop', { exact: true }).first().click();
      await expect(page.getByText('Pinebridge Technology', { exact: true })).toBeVisible();
      await expect(page.getByText('₹50,000.01', { exact: true }).first()).toBeVisible();
      await page.getByLabel('Quantity', { exact: true }).fill('2');
      await expect(page.getByText('₹1,00,000.02', { exact: true })).toBeVisible();
      await expect(page.getByText('Manager, then Finance', { exact: true })).toBeVisible();
      const justification = 'Engineering workstation for browser acceptance ' + device;
      await page
        .getByRole('textbox', { name: 'Business justification', exact: true })
        .fill(justification);
      await shot('purchase-request-form');
      await page.getByRole('button', { name: 'Save draft', exact: true }).click();
      const saved = page.getByText(/^Draft saved\. PR-/);
      await expect(saved).toBeVisible();
      const requestNumber = (await saved.textContent()).match(/PR-[\w-]+/)[0];
      await page.getByRole('button', { name: 'Back to My Requests' }).click();
      await navigateToRow(page, requestNumber);
      await objectAction(page, 'Edit draft');
      await expect(
        page.getByRole('textbox', { name: 'Business justification', exact: true }),
      ).toHaveValue(justification);
      await page.getByLabel('Quantity', { exact: true }).fill('3');
      await expect(page.getByText('₹1,50,000.03', { exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Submit request', exact: true }).click();
      await expect(page).toHaveURL(/employee\/index\.html#\/Requests/);
      const details = page.url();
      await expect(page.getByText('Pending manager', { exact: true }).first()).toBeVisible();
      await expect(page.getByText(requestNumber, { exact: true }).first()).toBeVisible();
      await shot('purchase-request-details');

      for (const [login, inbox, result] of [
        ['meera', 'My Inbox', 'Pending finance'],
        ['tara', 'Finance Inbox', 'Approved'],
      ]) {
        await signIn(page, login);
        await page.getByRole('link', { name: inbox, exact: true }).click();
        const role = login === 'meera' ? 'manager' : 'finance';
        await expect(page.getByText(requestNumber, { exact: true }).first()).toBeVisible();
        await shot(role + '-inbox');
        await navigateToRow(page, requestNumber);
        await objectAction(page, 'Approve');
        const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog'));
        await expect(dialog).toBeVisible();
        if (login === 'meera') await shot('manager-approval-dialog');
        await dialog.getByRole('button', { name: /^(OK|Approve)$/ }).click();
        await expect(page.getByText(result, { exact: true }).first()).toBeVisible();
      }

      await signIn(page, 'asha');
      await page.goto(details);
      await expect(page.getByText('Approved', { exact: true }).first()).toBeVisible();
      await objectAction(page, 'Approval timeline');
      await expect(page.getByText('Current stage · Approved', { exact: true })).toBeVisible();
      await expect(page.getByText(/finance/i).first()).toBeVisible();
      const history = await page.request.get(
        new URL(details).origin +
          '/odata/v4/employee/' +
          new URL(details).hash.slice(2) +
          '/history',
      );
      const events = (await history.json()).value;
      expect(events.map(({ approvalRole }) => approvalRole)).toEqual([
        'Employee',
        'Manager',
        'Finance',
      ]);
      const times = events.map(({ timestamp }) => timestamp);
      expect(times).toEqual([...times].sort());
      await shot('approval-history');
      await page.locator('#notifications-link').click();
      const notification = page
        .getByRole('row')
        .filter({ hasText: requestNumber + ' · Finance approved' });
      await expect(notification).toBeVisible();
      await notification.getByRole('button', { name: 'Mark as read' }).click();
      await expect(notification.getByRole('button', { name: 'Mark as read' })).toHaveCount(0);
      await notification.getByRole('button', { name: 'Open request' }).click();
      await expect(page).toHaveURL(details);
      await signIn(page, 'dev');
      await page.getByRole('link', { name: 'Management Dashboard' }).click();
      await expect(page.getByText(requestNumber, { exact: true }).first()).toBeVisible();
      await shot('administrator-dashboard');
      for (const [name, action, image] of [
        ['Manage Products', 'Engineering laptop', 'product-administration'],
        ['Manage Suppliers', 'Pinebridge Technology', 'supplier-administration'],
      ]) {
        await page.getByRole('link', { name: 'ProcureFlow launchpad' }).click();
        await page.getByRole('link', { name, exact: true }).click();
        await expect(page.getByText(action, { exact: true }).first()).toBeAttached();
        await shot(image);
      }
      expect(errors).toEqual([]);
    },
  );
}
