export const workspaces = {
  Employee: [
    ['My Purchase Requests', 'employee/index.html'],
    ['Create Purchase Request', 'request/index.html'],
  ],
  Manager: [
    ['My Inbox', 'manager/index.html'],
    ['Completed Approvals', 'manager/index.html#/Completed'],
  ],
  Finance: [
    ['Finance Inbox', 'finance/index.html'],
    ['Completed Approvals', 'finance/index.html#/Completed'],
  ],
  Admin: [
    ['Management Dashboard', 'dashboard/index.html'],
    ['Manage Products', 'products/index.html'],
    ['Manage Suppliers', 'suppliers/index.html'],
    ['Integration Monitor', 'integration/index.html'],
    ['Workflow Monitor', 'workflow/index.html'],
  ],
};

function element(tag, text, parent) {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}

export function workspaceLink(parent, label, route) {
  const link = element('a', label, parent);
  link.href = '/ui/' + route;
  return link;
}

export function renderShell(header, { user, title, onLogout, navigation = false }) {
  header.className = 'pf-shell';
  header.replaceChildren();
  const brand = workspaceLink(header, '', '');
  brand.className = 'pf-brand';
  brand.setAttribute('aria-label', 'ProcureFlow launchpad');
  const logo = element('span', 'PF', brand);
  logo.className = 'pf-logo';
  logo.setAttribute('aria-hidden', 'true');
  element('span', 'ProcureFlow', brand);
  if (!user) return;

  if (title) element('span', title, header).className = 'pf-workspace-title';
  const actions = element('div', '', header);
  actions.className = 'pf-shell-actions';

  if (navigation) {
    const menu = element('details', '', actions);
    element('summary', 'Workspaces', menu);
    const links = element('nav', '', menu);
    links.className = 'pf-menu';
    links.setAttribute('aria-label', 'Workspaces');
    for (const [name, route] of workspaces[user.role] ?? []) workspaceLink(links, name, route);
  }
  const notices = workspaceLink(actions, 'Notifications', 'notifications/index.html');
  notices.id = 'notifications-link';
  const profile = element('details', '', actions);
  element('summary', user.name + ' · ' + user.role, profile).id = 'identity';
  const group = element('div', '', profile);
  group.className = 'pf-menu';
  element('p', user.department, group);
  const logout = element('button', 'Sign out', group);
  logout.type = 'button';
  const status = element('p', '', group);
  status.setAttribute('role', 'status');
  status.hidden = true;
  logout.addEventListener('click', async () => {
    logout.disabled = true;
    status.hidden = true;
    try {
      if (onLogout) await onLogout();
      else if (user.localDemo) {
        const response = await fetch('/demo/session', { method: 'DELETE' });
        if (!response.ok) throw new Error();
        location.assign('/ui/');
      } else location.assign('/signout');
    } catch {
      status.textContent = 'Sign-out failed. Try again.';
      status.hidden = false;
    } finally {
      logout.disabled = false;
    }
  });

  const refresh = async () => {
    try {
      const response = await fetch(
        '/odata/v4/personal/Notifications/$count?$filter=readAt%20eq%20null',
      );
      if (response.ok) {
        const count = Number(await response.text());
        notices.textContent = count ? 'Notifications (' + count + ')' : 'Notifications';
      }
    } catch {
      notices.textContent = 'Notifications';
    }
  };
  header.refreshNotifications = refresh;
  refresh();
}
