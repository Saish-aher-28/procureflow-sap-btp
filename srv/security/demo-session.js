'use strict';

const { randomBytes } = require('node:crypto');
const cds = require('@sap/cds');

function installDemoSession(app, express, users) {
  const sessions = new Map();
  const lifetime = 60 * 60 * 1000;
  const tokenOf = (req) =>
    /(?:^|; *)pf_demo=([a-f0-9]{48})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];
  const cookieOptions = (req) => ({
    httpOnly: true,
    sameSite: 'strict',
    secure: req.secure || req.headers['x-forwarded-proto'] === 'https',
    path: '/',
  });

  function current(req) {
    const token = tokenOf(req);
    const session = sessions.get(token);
    if (session?.expires > Date.now()) return session;
    sessions.delete(token);
  }

  function revoke(req, res) {
    sessions.delete(tokenOf(req));
    res.clearCookie('pf_demo', cookieOptions(req));
  }

  function sameOrigin(req, res, next) {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.get('origin');
    const site = req.get('sec-fetch-site');
    if (site && site !== 'same-origin')
      return res.status(403).json({ error: 'Cross-origin request denied.' });
    if (origin) {
      try {
        if (new URL(origin).host !== req.get('host') && site !== 'same-origin')
          return res.status(403).json({ error: 'Cross-origin request denied.' });
      } catch {
        return res.status(403).json({ error: 'Invalid origin.' });
      }
    } else if (current(req) && site !== 'same-origin') {
      return res.status(403).json({ error: 'A same-origin browser session is required.' });
    }
    next();
  }

  app.use(['/demo/session', '/odata/v4'], sameOrigin);
  function profile(session) {
    if (!session) return null;
    const { name, role, department, expires } = session;
    return { name, role, department, expires, localDemo: true };
  }
  const demoAccounts = [
    ['Employee', 'asha'],
    ['Manager', 'meera'],
    ['Finance', 'tara'],
    ['Administrator', 'dev'],
  ].flatMap(([role, login]) =>
    users[login]?.password === 'demo' ? [{ role, login, password: 'demo' }] : [],
  );
  const config = (req, res) =>
    res.set('Cache-Control', 'no-store').json({
      mockAuthentication: true,
      accounts: demoAccounts,
      user: profile(current(req)),
    });
  app.get(['/demo/config', '/ui/shared/runtime-config.json'], config);
  app.get('/demo/session', (req, res) => {
    res.set('Cache-Control', 'no-store');
    const session = current(req);
    if (!session) return res.status(401).json({ error: 'Sign in to continue.' });
    res.json(profile(session));
  });
  app.delete('/demo/session', (req, res) => {
    revoke(req, res);
    res.status(204).end();
  });
  app.post('/demo/session', express.json({ limit: '2kb' }), async (req, res) => {
    revoke(req, res);
    const { login, password } = req.body ?? {};
    const user = typeof login === 'string' && Object.hasOwn(users, login) ? users[login] : null;
    if (!user || typeof user !== 'object' || user.password !== password)
      return res.status(401).json({ error: 'Invalid demonstration credentials.' });
    const person = await cds.db.run(
      SELECT.one
        .from(cds.entities('procureflow').Employees)
        .columns('fullName', 'role', 'department')
        .where({ login, active: true }),
    );
    const permitted =
      person &&
      (Array.isArray(user.roles) ? user.roles.includes(person.role) : user.roles?.[person.role]);
    if (!permitted) return res.status(403).json({ error: 'No active workspace is assigned.' });
    for (const [token, session] of sessions)
      if (session.expires < Date.now()) sessions.delete(token);
    if (sessions.size >= 1000) return res.status(503).json({ error: 'Session capacity reached.' });
    const token = randomBytes(24).toString('hex');
    sessions.set(token, {
      authorization: 'Basic ' + Buffer.from(login + ':' + password).toString('base64'),
      expires: Date.now() + lifetime,
      name: person.fullName,
      role: person.role,
      department: person.department,
    });
    return res
      .cookie('pf_demo', token, { ...cookieOptions(req), maxAge: lifetime })
      .status(204)
      .end();
  });

  const workspaces = {
    employee: 'Employee',
    request: 'Employee',
    manager: 'Manager',
    finance: 'Finance',
    dashboard: 'Admin',
    products: 'Admin',
    suppliers: 'Admin',
    integration: 'Admin',
    workflow: 'Admin',
    notifications: '*',
    timeline: '*',
  };
  app.use('/ui', (req, res, next) => {
    const match = /^\/([a-z]+)\/(?:index\.html)?$/.exec(req.path);
    const role = match && workspaces[match[1]];
    if (!role) return next();
    res.set('Cache-Control', 'no-store');
    const session = current(req);
    if (!session) return res.redirect('/ui/?login=required');
    if (role !== '*' && role !== session.role) return res.redirect('/ui/denied.html');
    next();
  });

  app.use('/odata/v4', (req, _res, next) => {
    const session = current(req);
    if (!req.headers.authorization && session) req.headers.authorization = session.authorization;
    next();
  });
}

module.exports = { installDemoSession };
