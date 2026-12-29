'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const { join } = require('node:path');
const { spawnSync } = require('node:child_process');
const yaml = require('js-yaml');
// TypeScript 7 exposes a native compiler. Check syntax here, then type-check
// and run both generated clients in the integration suite.
function checkTypeScript(dir) {
  const sources = fs.readdirSync(dir).filter(f => f.endsWith('.ts')).map(f => join(dir, f));
  assert.ok(sources.length > 0);
  const check = spawnSync(process.execPath,
    ['node_modules/typescript/bin/tsc', '--ignoreConfig', '--noCheck', '--noEmit', ...sources],
    { encoding: 'utf8' });
  assert.equal(check.status, 0, check.stdout + check.stderr);
}
const { readOperations } = require('../lib/openapi');
const { render } = require('../lib/render');

const cli = join(__dirname, '../index.js');
const modes = ['-ts', '-js'];
const base = { openapi: '3.0.3', paths: { '/ping': { get: { operationId: 'ping' } } } };

function sandbox(t) {
  const dir = fs.mkdtempSync(join(os.tmpdir(), 'openapi cli '));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function run(...args) {
  return spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
}

for (const mode of modes) {
  const ext = mode === '-js' ? 'js' : 'ts';
  const flag = mode ? [mode] : [];
  for (const version of ['2.0', '3.0.3', '3.1.1']) {
    for (const format of ['json', 'yaml', 'yml']) {
      for (const param of [false, true]) {
        test([ext, version, format, param ? 'path parameter' : 'no arguments'].join(' / '), t => {
          const old = version === '2.0';
          const origin = old ? { swagger: version, schemes: ['https'], host: 'example.com', basePath: '/v1' }
            : { openapi: version, servers: [{ url: 'https://example.com/v1' }] };
          const parameters = param ? [{ in: 'path', name: 'id', required: true,
            ...(old ? { type: 'string' } : { schema: { type: 'string' } }) }] : [];
          const route = param ? '/users/{id}' : '/users';
          const api = { ...origin, info: { title: 'Test', version: '1' },
            paths: { [route]: { get: { operationId: 'GetUsers', parameters, responses: { 200: { description: 'OK' } } } } } };
          const dir = sandbox(t);
          const input = join(dir, 'api.' + format);
          const out = join(dir, 'nested', 'generated');
          fs.writeFileSync(input, format === 'json' ? JSON.stringify(api) : yaml.dump(api));
          const result = run('-i', input, '-o', out, '-t', ...flag);
          assert.equal(result.status, 0, result.stderr);
          assert.match(result.stdout, /Total services generated: 1/);
          assert.deepEqual(fs.readdirSync(out).sort(), ['GetUsers.service.' + ext,
            'GetUsers.service.test.' + ext].sort());
          const service = fs.readFileSync(join(out, 'GetUsers.service.' + ext), 'utf8');
          assert.match(service, /export (class|const) GetUsersService/);
          assert.ok(service.includes('https://example.com/v1'));
          assert.ok(!service.includes('{id}'));
          assert.ok(service.includes('encodeURIComponent') === param);
          assert.match(service, /get(: function)?\(/);
          if (ext === 'ts') checkTypeScript(out);
          else for (const file of fs.readdirSync(out)) {
            const source = fs.readFileSync(join(out, file), 'utf8');
            const check = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: source });
            assert.equal(check.status, 0, String(check.stderr));
          }
        });
      }
    }
  }

  test(ext + ' long flags, uppercase extension, BOM, idempotence', t => {
    const dir = sandbox(t);
    const input = join(dir, 'input.JSON');
    fs.writeFileSync(input, '\uFEFF' + JSON.stringify(base));
    const args = ['--input', input, '--output', dir, ...[mode === '-ts' ? '--typescript' : '--javascript']];
    assert.equal(run(...args).status, 0);
    const service = join(dir, 'ping.service.' + ext);
    const contents = fs.readFileSync(service, 'utf8');
    assert.equal(fs.existsSync(join(dir, 'ping.service.test.' + ext)), false);
    assert.equal(run(...args, '--test').status, 0);
    assert.equal(fs.readFileSync(service, 'utf8'), contents);
    assert.ok(fs.existsSync(join(dir, 'ping.service.test.' + ext)));
  });
}

function parse(t, doc) {
  const file = join(sandbox(t), 'api.json');
  fs.writeFileSync(file, JSON.stringify(doc));
  return readOperations(file);
}

test('help and invalid options', () => {
  for (const flag of ['-h', '--help']) assert.match(run(flag).stdout, /Usage:/);
  assert.match(run('--foo').stderr, /Unknown parameter/);
  assert.equal(run().status, 1);
  assert.equal(run('-o').status, 1);
});

test('requires a language and gives TypeScript precedence as in 1.0.3', t => {
  const dir = sandbox(t);
  const args = ['-i', 'examples/projects.yaml', '-o', dir];
  assert.equal(run(...args).status, 1);
  assert.equal(run(...args, '-ts', '-js').status, 0);
  assert.ok(fs.existsSync(join(dir, 'ListProjects.service.ts')));
  assert.ok(!fs.existsSync(join(dir, 'ListProjects.service.js')));
});

test('operation, path and root servers, empty lists and metadata', t => {
  const ops = parse(t, { openapi: '3.0.1', servers: [{ url: '/root/' }], paths: {
    'x-ignore': {}, '/a': { servers: [{ url: '/item' }], 'x-meta': {}, description: 'd', summary: 's',
      get: { servers: [{ url: '/op' }] }, put: { servers: [] } }, '/b': { post: {} } } });
  assert.deepEqual(ops.map(o => o.base), ['/op', '/item', '/root']);
  assert.deepEqual(ops.map(o => o.name), ['getA', 'putA', 'postB']);
  assert.equal(parse(t, { ...base, servers: [] })[0].base, '');
});

test('Swagger scheme override, protocol-relative and hostless URLs', t => {
  const doc = { swagger: '2.0', paths: { '/a': { get: { schemes: ['https'] }, post: {} } }, basePath: '/v1' };
  assert.equal(parse(t, doc)[0].base, '/v1');
  assert.deepEqual(parse(t, { ...doc, host: 'a.test' }).map(o => o.base), ['https://a.test/v1', '//a.test/v1']);
});

test('local refs, escaped pointer tokens and parameter override', t => {
  const q = { name: 'q', in: 'query', schema: { type: 'string' } };
  const doc = { openapi: '3.1.0', paths: { '/a': { $ref: '#/items/a~1b~0c' } },
    items: { 'a/b~c': { parameters: [q, { ...q, name: 'h', in: 'header' }],
      get: { parameters: [{ $ref: '#/filter' }] } } }, filter: { ...q, schema: { type: 'number' } } };
  assert.deepEqual(parse(t, doc)[0].params.map(p => [p.name, p.schema.type]), [['q', 'number'], ['h', 'string']]);
});

test('string literals, invalid identifiers and device names remain valid source', t => {
  const ops = parse(t, { openapi: '3.0.0', servers: [{ url: "https://a.test/'\n\"${x}", variables: { x: { default: '{x}' } } }],
    paths: { "/it's": { get: { operationId: '../unsafe-name' }, put: { operationId: 'CON' },
      patch: { operationId: '42 things' }, delete: { operationId: 'Mañana' } } } });
  assert.deepEqual(ops.map(o => o.name), ['_unsafe_name', '_CON', '_42_things', 'Mañana']);
  const dir = sandbox(t);
  for (const [file, text] of render(ops, { ts: true, test: true })) {
    assert.ok(!/[\/\\]/.test(file));
    fs.writeFileSync(join(dir, file), text);
  }
  checkTypeScript(dir);
});

for (const [name, doc, expected] of [
  ['empty document', null, /API document/],
  ['missing paths', { openapi: '3.0.0' }, /paths/],
  ['unsupported version', { swagger: '1.2' }, /version/],
  ['broken parameter', { ...base, paths: { '/a': { get: { parameters: [{}] } } } }, /name/],
  ['missing ref', { ...base, paths: { '/a': { $ref: '#/missing' } } }, /Missing reference/],
  ['remote ref', { ...base, paths: { '/a': { $ref: 'https://example.org/api' } } }, /local references/],
  ['cyclic ref', { ...base, paths: { '/a': { $ref: '#/paths/~1a' } } }, /Circular reference/],
  ['file collision', { ...base, paths: { '/a': { get: { operationId: 'a' }, put: { operationId: 'A' } } } }, /Conflicting/]
]) {
  test(name + ' fails before writing files', t => {
    const dir = sandbox(t);
    const input = join(dir, 'test.json');
    fs.writeFileSync(input, JSON.stringify(doc));
    const result = run('-i', input, '-o', dir, '-ts');
    assert.equal(result.status, 1);
    assert.match(result.stderr, expected);
    assert.deepEqual(fs.readdirSync(dir), ['test.json']);
  });
}

test('invalid input, missing file and unsupported extension', t => {
  const dir = sandbox(t);
  for (const ext of ['json', 'yaml', 'txt', 'missing']) {
    const file = join(dir, 'invalid.' + ext);
    if (ext !== 'missing') fs.writeFileSync(file, '{');
    const result = run('-i', file, '-o', join(dir, 'out'), '-ts');
    assert.equal(result.status, 1);
    assert.equal(fs.existsSync(join(dir, 'out')), false);
  }
});

test('refuses to modify another file through a hard link', t => {
  const dir = sandbox(t);
  const input = join(dir, 'api.json');
  const content = JSON.stringify(base);
  fs.writeFileSync(input, content);
  fs.linkSync(input, join(dir, 'ping.service.ts'));
  const result = run('-i', input, '-o', dir, '-ts');
  assert.equal(result.status, 1);
  assert.equal(fs.readFileSync(input, 'utf8'), content);
});
