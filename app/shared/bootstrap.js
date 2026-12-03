'use strict';

const loader = document.currentScript;
const url = window.location.origin;
const target = document.getElementById('content');

async function bootstrap() {
  const roles = {
    employee: 'Employee',
    request: 'Employee',
    manager: 'Manager',
    finance: 'Finance',
    dashboard: 'Admin',
    products: 'Admin',
    suppliers: 'Admin',
    integration: 'Admin',
    workflow: 'Admin',
  };
  const role = roles[location.pathname.split('/')[2]];
  try {
    const response = await fetch('/odata/v4/personal/profile()');
    if (response.status === 401) return location.replace('/ui/?login=required');
    if (response.status === 403) return location.replace('/ui/denied.html');
    if (!response.ok) throw new Error();
    const user = await response.json();
    if (role && user.role !== role) return location.replace('/ui/denied.html');
    const { renderShell } = await import('./shell.js');
    const header = document.createElement('header');
    document.body.prepend(header);
    const titles = {
      employee: 'My Purchase Requests',
      request: 'Purchase request editor',
      manager: 'Manager approvals',
      finance: 'Finance approvals',
      dashboard: 'Management Dashboard',
      products: 'Product Administration',
      suppliers: 'Supplier Administration',
      integration: 'Integration Monitor',
      workflow: 'Workflow Monitor',
      notifications: 'Notifications',
      timeline: 'Approval history',
    };
    if (user.localDemo) window['sap-ui-config'] = { 'xx-component-preload': 'off' };
    renderShell(header, { user, title: titles[location.pathname.split('/')[2]], navigation: true });
    window.addEventListener('procureflow-notifications', () => header.refreshNotifications());
  } catch {
    target.textContent = 'Unable to open this workspace. Reload the page to try again.';
    return;
  }
  const probe = await fetch('/ui/resources/sap-ui-core.js', { method: 'HEAD' }).catch(() => null);
  const script = document.createElement('script');
  script.id = 'sap-ui-bootstrap';
  script.src =
    probe?.ok && /javascript/.test(probe.headers.get('content-type') ?? '')
      ? url + '/ui/resources/sap-ui-core.js'
      : 'https://ui5.sap.com/1.136.11/resources/sap-ui-core.js';
  script.dataset.sapUiFlexibilityServices = '[]';
  script.dataset.sapUiTheme = 'sap_horizon';
  script.dataset.sapUiAsync = 'true';
  script.dataset.sapUiCompatVersion = 'edge';
  script.addEventListener('error', () => {
    target.textContent =
      'SAPUI5 could not load. Check the connection or install the local UI5 runtime.';
  });
  if (loader.dataset.component) {
    const name = loader.dataset.component;
    script.dataset.sapUiResourceroots = JSON.stringify({
      [name]: './',
      'procureflow.shared': '../shared/',
    });
    script.dataset.sapUiOninit = 'module:sap/ui/core/ComponentSupport';
    target.textContent = '';
    const container = document.createElement('div');
    container.className = 'procureflow-component';
    container.dataset.sapUiComponent = '';
    container.dataset.name = name;
    container.dataset.height = '100%';
    container.dataset.id = 'procureflow';
    target.append(container);
  } else {
    script.dataset.sapUiResourceroots =
      '{"procureflow.page":"./","procureflow.shared":"../shared/"}';
    script.dataset.sapUiOninit = 'module:procureflow/page/Main';
  }
  document.head.append(script);
}
bootstrap();
