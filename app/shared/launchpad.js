import { renderShell, workspaceLink, workspaces } from './shell.js';

const byId = (id) => document.getElementById(id);
const form = byId('demo-login');
const status = byId('login-status');
const heading = byId('heading');
let local = false;
let generation = 0;

async function read(path, type = 'json') {
  const response = await fetch('/odata/v4/' + path);
  if (!response.ok) throw new Error('Unable to load workspace data.');
  return response[type]();
}

async function overview(user, version) {
  const role = user.role;
  const isEmployee = role === 'Employee';
  const scope = role.toLowerCase();
  const count = (filter) =>
    read(
      scope + '/Requests/$count' + (filter ? '?$filter=' + encodeURIComponent(filter) : ''),
      'text',
    );
  const cards = isEmployee
    ? [
        ['Total requests', ''],
        ['Draft requests', "status eq 'DRAFT'"],
        ['Pending approvals', "status eq 'PENDING_MANAGER' or status eq 'PENDING_FINANCE'"],
        ['Approved requests', "status eq 'APPROVED'"],
        ['Rejected requests', "status eq 'REJECTED'"],
      ]
    : [['Pending approvals', "status eq 'PENDING_" + role.toUpperCase() + "'"]];
  const messages = byId('overview-status');
  messages.textContent = 'Loading requests…';
  try {
    const [values, recent] = await Promise.all([
      Promise.all(cards.map(([, filter]) => count(filter))),
      isEmployee &&
        read(
          'employee/Requests?$select=ID,requestNumber,statusLabel,totalAmount,currency&$orderby=modifiedAt desc&$top=5',
        ),
    ]);
    if (version !== generation) return;
    const metrics = byId('metrics');
    for (const [index, [label]] of cards.entries()) {
      const card = document.createElement('div');
      const title = document.createElement('span');
      title.textContent = label;
      const value = document.createElement('strong');
      value.textContent = values[index];
      card.append(title, value);
      metrics.append(card);
    }
    if (recent) {
      byId('recent-panel').hidden = false;
      for (const row of recent.value) {
        const item = document.createElement('li');
        workspaceLink(item, row.requestNumber, 'employee/index.html#/Requests(' + row.ID + ')');
        const state = document.createElement('span');
        state.textContent = row.statusLabel;
        const amount = document.createElement('span');
        amount.textContent = new Intl.NumberFormat('en-IN', {
          style: 'currency',
          currency: row.currency,
        }).format(row.totalAmount);
        item.append(state, amount);
        byId('recent').append(item);
      }
      if (!recent.value.length) {
        const empty = document.createElement('li');
        empty.textContent = 'You have no purchase requests yet.';
        byId('recent').append(empty);
      }
    }
    messages.textContent = '';
  } catch (error) {
    if (version === generation) messages.textContent = error.message;
  }
}

function render(user) {
  const version = ++generation;
  document.body.classList.toggle('pf-sign-in', !user && local);
  form.hidden = Boolean(user) || !local;
  const nav = byId('workspaces');
  nav.replaceChildren();
  byId('metrics').replaceChildren();
  byId('recent').replaceChildren();
  byId('recent-panel').hidden = true;
  byId('overview').hidden = !user || user.role === 'Admin';
  heading.textContent = user
    ? {
        Employee: 'My procurement workspace',
        Manager: 'Manager workspace',
        Finance: 'Finance workspace',
        Admin: 'Administration workspace',
      }[user.role]
    : 'Procurement workspace';
  renderShell(byId('shell'), { user, onLogout: local ? logout : undefined });
  if (!user) return;
  for (const [label, route] of [
    ...(workspaces[user.role] ?? []),
    ['Notifications', 'notifications/index.html'],
  ])
    workspaceLink(nav, label, route);
  if (user.role !== 'Admin') overview(user, version);
}

async function session() {
  const response = await fetch(local ? '/demo/session' : '/odata/v4/personal/profile()');
  render(response.ok ? await response.json() : null);
  if (!response.ok && !local) status.textContent = 'Your account has no active workspace.';
}

function setupDemoAccounts(accounts) {
  const label = document.createElement('label');
  label.htmlFor = 'demo-role';
  label.textContent = 'Demonstration role';
  const select = document.createElement('select');
  select.id = 'demo-role';
  select.add(new Option('Choose a role', ''));
  for (const account of accounts) select.add(new Option(account.role, account.login));
  select.addEventListener('change', () => {
    const account = accounts.find(({ login }) => login === select.value);
    byId('account').value = account?.login ?? '';
    byId('password').value = account?.password ?? '';
  });
  byId('demo-accounts').append(label, select);
}
byId('show-password').addEventListener('click', (event) => {
  const field = byId('password');
  const show = field.type === 'password';
  field.type = show ? 'text' : 'password';
  event.target.textContent = show ? 'Hide' : 'Show';
  event.target.setAttribute('aria-pressed', String(show));
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!local) return;
  const button = form.querySelector('[type=submit]');
  if (button.disabled) return;
  button.disabled = true;
  button.textContent = 'Signing in…';
  try {
    const response = await fetch('/demo/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
    });
    if (response.ok) {
      form.reset();
      byId('password').type = 'password';
      byId('show-password').textContent = 'Show';
      byId('show-password').setAttribute('aria-pressed', 'false');
    }
    if (response.ok) await session();
    else render(null);
    status.textContent = response.ok
      ? ''
      : response.status === 401
        ? 'Sign-in failed. Check your account and password.'
        : 'Sign-in failed. Check that your account has an active workspace.';
  } catch {
    render(null);
    status.textContent = 'The sign-in service is unavailable.';
  } finally {
    button.disabled = false;
    button.textContent = 'Sign in';
  }
});

async function logout() {
  const response = await fetch('/demo/session', { method: 'DELETE' });
  if (!response.ok) throw new Error();
  render(null);
  status.textContent = 'Signed out.';
  byId('account').focus();
}

render(null);
fetch('/ui/shared/runtime-config.json')
  .then(async (response) => {
    if (!response.ok) throw new Error();
    const config = await response.json();
    local = config.mockAuthentication === true;
    if (local) {
      setupDemoAccounts(config.accounts);
      render(config.user);
      if (!config.user && new URLSearchParams(location.search).has('login'))
        status.textContent = 'Sign in to open your workspace.';
    } else return session();
  })
  .catch(() => {
    status.textContent = 'Unable to load the workspace.';
  });
