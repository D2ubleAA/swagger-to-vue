'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { readOperations } = require('../lib/openapi');
const { version } = require('../package.json');

const args = ['-ts'];
function run(...flags) {
  return spawnSync(process.execPath, ['index.js', ...args, ...flags], { encoding: 'utf8' });
}

function temp(t) {
  const dir = fs.mkdtempSync(join(tmpdir(), 'openapi tests '));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// Captured from the npm tarball of 1.0.4 using these same two specifications.
// Sort file names before hashing so the comparison works on any file system.
const fingerprints = {
  "ts": "fa337108f2e97a4402360ffe03b11fd4d3d63e9654dc27e8bf2c5cd45784e240",
  "js": "c6d9d13f85752eb8e2210648ed8314fbf154c52957723f2ed07e07cbd93a7467"
};
for (const [mode, hash] of Object.entries(fingerprints)) {
  test(mode + ' keeps the default output of 1.0.4 byte-for-byte', t => {
    const dir = temp(t);
    for (const spec of ['examples/projects.yaml', 'examples/books.json']) {
      const flags = mode === 'angular' ? [] : ['-' + mode];
      const result = spawnSync(process.execPath, ['index.js', '-t', '-i', spec, '-o', dir, ...flags]);
      assert.equal(result.status, 0, String(result.stderr));
    }
    const files = fs.readdirSync(dir).sort().map(f => [f, fs.readFileSync(join(dir, f), 'utf8')]);
    assert.equal(createHash('sha256').update(JSON.stringify(files)).digest('hex'), hash);
  });
}

test('prints the version without reading a spec', () => {
  for (const flag of ['--version', '-v']) assert.equal(run(flag).stdout.trim(), version);
});

test('preview and check never create the output folder', t => {
  const dir = join(temp(t), 'missing');
  const flags = ['-i', 'examples/projects.yaml', '-o', dir, '--typed', '--vitest'];
  const preview = run(...flags, '--dry-run');
  assert.equal(preview.status, 0, preview.stderr);
  assert.match(preview.stdout, /UpdateProject\.service\./);
  assert.equal(run(...flags, '--check').status, 1);
  assert.equal(run(...flags, '--check', '--dry-run').status, 1);
  assert.equal(fs.existsSync(dir), false);
});

test('check detects missing and changed files, tolerates CRLF and preserves edits', t => {
  const dir = temp(t);
  const flags = ['-i', 'examples/projects.yaml', '-o', dir, '--base-url', '/local/', '--typed'];
  assert.equal(run(...flags).status, 0);
  const file = join(dir, 'GetProject.service.ts');
  const content = fs.readFileSync(file, 'utf8');
  assert.ok(content.includes('"/local"'));
  fs.writeFileSync(file, content.replace(/\n/g, '\r\n'));
  assert.equal(run(...flags, '--check').status, 0);
  fs.writeFileSync(file, '// custom');
  assert.equal(run(...flags, '--check').status, 1);
  assert.equal(fs.readFileSync(file, 'utf8'), '// custom');
  fs.unlinkSync(file);
  assert.equal(run(...flags, '--check').status, 1);
  assert.equal(fs.existsSync(file), false);
});

test('rejects invalid overrides', () => {
  for (const url of ['--test', '/api?q=1', '/a#b', 'a b']) {
    assert.match(run('--base-url', url).stderr, /base URL/);
  }
});

test('typed mode requires a TypeScript target', () => {
  const result = spawnSync(process.execPath, ['index.js', '-i', 'examples/projects.yaml', '-o', '.', '-js', '--typed', '--dry-run']);
  assert.match(String(result.stderr), /requires TypeScript/);
});
function read(t, schema, responses) {
  const file = join(temp(t), 'typed.json');
  fs.writeFileSync(file, JSON.stringify({
    openapi: '3.1.1', components: { schemas: { Model: schema } },
    paths: { '/a': { post: { operationId: 'Save',
      requestBody: { required: true, content: {
        'application/json': { schema: { $ref: '#/components/schemas/Model' } }
      } },
      responses: responses || { 200: { content: {
        'application/vnd.test+json': { schema: { $ref: '#/components/schemas/Model' } }
      } } }
    } } }
  }));
  return readOperations(file, { typed: true })[0];
}

test('separates read-only and write-only fields, honors required keys and nullable types', t => {
  const op = read(t, { type: 'object', required: ['id', 'key'], properties: {
    id: { type: 'integer', readOnly: true },
    key: { type: 'string', writeOnly: true },
    'x-y': { type: ['boolean', 'null'] },
    status: { type: 'string', enum: ['a', 'b'], nullable: true }
  } });
  const [input, output] = op.declarations.split('\n');
  assert.ok(input.includes('"key": string') && !input.includes('"id"'));
  assert.ok(output.includes('"id": number') && !output.includes('"key"'));
  assert.ok(output.includes('"x-y"?: (boolean | null)'));
  assert.ok(output.includes('(("a" | "b") | null)'));
  assert.equal(op.params[0].example.key, 'sample');
});

test('handles unions, intersections, dictionaries and recursive properties', t => {
  const op = read(t, { allOf: [
    { type: 'object', properties: { child: { $ref: '#/components/schemas/Model' } } },
    { type: 'object', additionalProperties: { oneOf: [{ type: 'integer' }, { type: 'boolean' }] } }
  ] });
  assert.ok(op.declarations.includes('"child"?: unknown'));
  assert.ok(op.declarations.includes(' & Record<string, (number | boolean)>'));
});

test('combines success statuses and skips error-only models', t => {
  const op = read(t, {}, { 200: { schema: { type: 'string' } }, 204: {}, 500: { schema: { type: 'number' } } });
  assert.ok(op.declarations.includes('SaveResponse = string | void;'));
});

test('never downloads external models and reports unresolved references', t => {
  assert.throws(() => read(t, { $ref: './models.json#/Model' }), /Only local references/);
  assert.throws(() => read(t, { $ref: '#/Missing' }), /Missing reference/);
});

test('strict tracking detects removed services even on regeneration and preserves manual files', t => {
  const dir = temp(t);
  const spec = join(dir, 'input.json');
  const manual = join(dir, 'Custom.service.ts');
  fs.writeFileSync(manual, 'manually maintained');
  const doc = { openapi: '3.1.0', paths: {
    '/one': { get: { operationId: 'Keep' } },
    '/two': { patch: { operationId: 'UpdateProject' } }
  } };
  fs.writeFileSync(spec, JSON.stringify(doc));
  const flags = ['-i', spec, '-o', dir, '--typed', '--vitest'];
  const manifest = join(dir, '.swagger-to-vue.json');
  assert.match(run(...flags, '--check-strict').stderr, /--manifest/);
  assert.equal(run(...flags, '--manifest', '--dry-run').status, 0);
  assert.equal(fs.existsSync(manifest), false);
  assert.equal(run(...flags, '--manifest').status, 0);
  assert.equal(run(...flags, '--check-strict').status, 0);
  const original = fs.readFileSync(manifest, 'utf8');
  delete doc.paths['/two'];
  fs.writeFileSync(spec, JSON.stringify(doc));
  assert.equal(run(...flags, '--check').status, 0);
  for (const extra of [['--check-strict'], ['--manifest'], ['--manifest', '--check']]) {
    const result = run(...flags, ...extra);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Obsolete generated files: .*UpdateProject/);
    assert.equal(fs.readFileSync(manifest, 'utf8'), original);
    assert.ok(fs.existsSync(join(dir, 'UpdateProject.service.ts')));
  }
  for (const file of fs.readdirSync(dir).filter(file => file.startsWith('UpdateProject.'))) fs.unlinkSync(join(dir, file));
  assert.equal(run(...flags, '--check-strict').status, 1);
  assert.equal(run(...flags, '--manifest').status, 0);
  assert.equal(run(...flags, '--check-strict').status, 0);
  assert.equal(fs.readFileSync(manual, 'utf8'), 'manually maintained');
  fs.writeFileSync(manifest, JSON.stringify({ generator: 'swagger-to-vue', schema: 1, files: ['../outside'] }));
  assert.match(run(...flags, '--manifest').stderr, /Invalid manifest/);
  assert.equal(run(...flags, '--dry-run', '--check-strict').status, 1);
});

test('manifest opt-in protects conflicting hand-written services', t => {
  const dir = temp(t);
  const local = join(dir, 'GetProject.service.ts');
  fs.writeFileSync(local, 'custom client');
  const result = run('-i', 'examples/projects.yaml', '-o', dir, '--manifest');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /untracked file/);
  assert.equal(fs.readFileSync(local, 'utf8'), 'custom client');
  assert.deepEqual(fs.readdirSync(dir), ['GetProject.service.ts']);
});
