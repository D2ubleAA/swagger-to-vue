'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { join, resolve } = require('node:path');
const { tmpdir } = require('node:os');
const { name, version } = require('../package.json');

const dir = fs.mkdtempSync(join(tmpdir(), name + '-install-'));
const npm = (...args) => execFileSync(process.execPath, [process.env.npm_execpath, ...args], { encoding: 'utf8' });
const dest = resolve('.generated');
fs.mkdirSync(dest, { recursive: true });

try {
  const packed = JSON.parse(npm('pack', '--json', '--ignore-scripts', '--pack-destination', dest));
  const tar = Array.isArray(packed) ? packed[0] : packed[name];
  assert.equal(tar.version, version);
  const files = tar.files.map(file => file.path);
  for (const required of ['index.js', 'lib/render.js', 'README.md', 'CHANGELOG.md', 'LICENSE', 'examples/projects.yaml']) {
    assert.ok(files.includes(required), 'missing ' + required);
  }
  assert.ok(files.every(file => /^(index\.js|lib\/|examples\/|package\.json|README\.md|LICENSE|CHANGELOG\.md)/.test(file)));

  const manifest = { private: true, scripts: { smoke: name + ' -i node_modules/' + name + '/examples/projects.yaml -o out -t -ts' } };
  fs.writeFileSync(join(dir, 'package.json'), JSON.stringify(manifest));
  npm('install', '--prefix', dir, '--ignore-scripts', '--omit=dev', '--no-fund', '--no-audit', join(dest, tar.filename));
  npm('run', '--prefix', dir, '--silent', 'smoke');
  assert.equal(require(join(dir, 'node_modules', name, 'package.json')).version, version);
  for (const service of ['ListProjects', 'GetProject', 'UpdateProject']) {
    assert.ok(fs.existsSync(join(dir, 'out', service + '.service.ts')));
    assert.ok(fs.existsSync(join(dir, 'out', service + '.service.test.ts')));
  }
  const cmd = manifest.scripts.smoke.replace(' -o out ', ' -o typed ') + ' --typed --vitest --manifest';
  manifest.scripts.typed = cmd;
  manifest.scripts.check = cmd + ' --check';
  fs.writeFileSync(join(dir, 'package.json'), JSON.stringify(manifest));
  npm('run', '--prefix', dir, '--silent', 'typed');
  npm('run', '--prefix', dir, '--silent', 'check');
  assert.match(fs.readFileSync(join(dir, 'typed/UpdateProject.service.ts'), 'utf8'), /export type UpdateProjectRequest/);
  console.log(tar.filename, tar.integrity);
} finally {
  fs.rmSync(dir, { force: true, recursive: true });
}
