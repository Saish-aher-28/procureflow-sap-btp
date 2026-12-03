sap.ui.define([], function () {
  'use strict';

  const prefix = '/odata/v4/';

  async function checked(response) {
    if (response.status === 401) {
      location.assign('/ui/?login=required');
      throw new Error('Your session has expired.');
    }
    if (response.ok) return response;
    const result = await response.json().catch(() => null);
    const message =
      response.status >= 500
        ? 'The procurement service is temporarily unavailable.'
        : response.status === 403
          ? 'Your account is not authorized for this operation.'
          : (result?.error?.message ?? 'The operation could not be completed.');
    throw Object.assign(new Error(message), { status: response.status });
  }

  async function request(path, method = 'GET', data) {
    const url = prefix + path;
    const headers = { Accept: 'application/json' };
    if (method !== 'GET') {
      const root = path.split('/')[0];
      const probe = await checked(
        await fetch(prefix + root + '/', {
          headers: { 'X-CSRF-Token': 'Fetch' },
        }),
      );
      const token = probe.headers.get('X-CSRF-Token');
      if (token && token !== 'Required') headers['X-CSRF-Token'] = token;
    }
    if (data !== undefined) headers['Content-Type'] = 'application/json';
    const response = await checked(
      await fetch(url, {
        method,
        headers,
        body: data === undefined ? undefined : JSON.stringify(data),
      }),
    );
    return response.status === 204 ? null : response.json();
  }

  async function all(path) {
    const rows = [];
    let next = path;
    const visited = new Set();
    while (next) {
      if (visited.has(next)) throw new Error('The service returned a repeated page.');
      visited.add(next);
      const response = await request(next);
      if (!Array.isArray(response.value)) throw new Error('The service returned an invalid list.');
      rows.push(...response.value);
      const link = response['@odata.nextLink'];
      if (!link) break;
      const url = new URL(link, location.origin + prefix + next);
      if (url.origin !== location.origin || !url.pathname.startsWith(prefix))
        throw new Error('The service returned an invalid continuation link.');
      next = url.pathname.slice(prefix.length) + url.search;
    }
    return rows;
  }

  return { request, all };
});
