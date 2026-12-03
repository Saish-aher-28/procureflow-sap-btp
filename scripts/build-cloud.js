'use strict';

const { cpSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');

execFileSync('npm', ['run', 'build:frontend'], { stdio: 'inherit' });
execFileSync('node_modules/.bin/cds', ['build', '--production'], { stdio: 'inherit' });
mkdirSync('gen/router', { recursive: true });
for (const name of ['package.json', 'xs-app.json', 'start.js'])
  cpSync('router/' + name, 'gen/router/' + name);
cpSync('dist/ui', 'gen/router/resources', {
  recursive: true,
  filter: (source) => !source.endsWith('ui5.yaml'),
});
cpSync('server.js', 'gen/srv/server.js');
cpSync('srv', 'gen/srv/srv', {
  recursive: true,
  filter: (source) => !source.endsWith('.cds'),
});

const srvPackage = 'gen/srv/package.json';
const manifest = JSON.parse(readFileSync(srvPackage));
manifest.scripts = { start: 'cds-serve' };
delete manifest.workspaces;
delete manifest.devDependencies;
delete manifest.jest;
if (manifest.cds?.requires?.auth) manifest.cds.requires.auth = { kind: 'xsuaa' };
writeFileSync(srvPackage, JSON.stringify(manifest, null, 2) + '\n');
for (const directory of ['gen/srv', 'gen/router']) {
  execFileSync(
    'npm',
    ['install', '--package-lock-only', '--ignore-scripts', '--workspaces=false'],
    { cwd: directory, stdio: 'inherit' },
  );
}
