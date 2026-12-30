'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync, spawnSync } = require('node:child_process');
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
  for (const required of ['index.js', 'lib/render.js', 'README.md', 'CHANGELOG.md', 'LICENSE', 'examples/books.json', 'examples/projects.yaml']) {
    assert.ok(files.includes(required), 'missing ' + required);
  }
  assert.ok(files.every(file => /^(index\.js|lib\/|examples\/|package\.json|README\.md|LICENSE|CHANGELOG\.md)/.test(file)));

  const manifest = { private: true, scripts: { smoke: name + ' -i node_modules/' + name + '/examples/projects.yaml -o out -t -ts' } };
  fs.writeFileSync(join(dir, 'package.json'), JSON.stringify(manifest));
  const install = ['install', '--prefix', dir, '--ignore-scripts', '--omit=dev', '--no-fund', '--no-audit', join(dest, tar.filename)];
  npm(...install, '--omit=optional');
  const modules = join(dir, 'node_modules');
  assert.deepEqual(fs.readdirSync(modules).filter(entry => !entry.startsWith('.')), [name]);
  const cli = ['--no-global-search-paths', join(modules, name, 'index.js'), '-ts'];
  const examples = join(modules, name, 'examples');
  const json = [...cli, '-i', join(examples, 'books.json'), '-o', 'json-out', '-t', '--manifest'];
  execFileSync(process.execPath, json, { cwd: dir });
  execFileSync(process.execPath, [...json, '--check-strict'], { cwd: dir });
  assert.ok(fs.existsSync(join(dir, 'json-out/LookUp.service.ts')));

  const yaml = [...cli, '-i', join(examples, 'projects.yaml'), '-o', 'out'];
  const missing = spawnSync(process.execPath, yaml, { cwd: dir, encoding: 'utf8' });
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /YAML input requires js-yaml/);
  assert.equal(fs.existsSync(join(dir, 'out')), false);

  npm(...install, '--include=optional');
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
