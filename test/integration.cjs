'use strict';

const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

function run(...args) {
  execFileSync(process.execPath, args, { stdio: 'inherit' });
}

const root = '.generated/integration';
fs.rmSync(root, { force: true, recursive: true });
fs.mkdirSync(root, { recursive: true });

// Exercise every supported verb, including methods without a request body.
const paths = {};
for (const verb of ['get', 'put', 'post', 'delete', 'patch', 'options', 'head', 'trace']) {
  paths['/example/' + verb] = { [verb]: {
    operationId: 'example_' + verb,
    responses: { '200': { description: 'OK' } }
  } };
}
paths['/search'] = {
  post: {
    operationId: 'Search',
    parameters: [
      { in: 'query', name: 'filter', style: 'deepObject', schema: { type: 'object' } },
      { in: 'query', name: 'class', schema: { type: 'integer' } },
      { in: 'header', name: 'X-Api-Key', required: true, schema: { type: 'string' } }
    ],
    responses: { '200': { description: 'OK' } }
  }
};
paths['/uploads'] = {
  post: {
    operationId: 'Upload',
    consumes: ['multipart/form-data'],
    parameters: [
      { in: 'formData', name: 'file', type: 'file', required: true },
      { in: 'formData', name: 'label', type: 'string' }
    ],
    responses: { '200': { description: 'OK' } }
  }
};
const upload = paths['/uploads'];
delete paths['/uploads'];
fs.writeFileSync(root + '/form.json', JSON.stringify({ swagger: '2.0', paths: { '/uploads': upload } }));
fs.writeFileSync(root + '/verbs.json', JSON.stringify({ openapi: '3.0.3', paths }));

function generate(dir, ...flags) {
  for (const file of ['examples/projects.yaml', 'examples/books.json', root + '/verbs.json', root + '/form.json']) {
    run('index.js', '-t', '-i', file, '-o', dir, ...flags);
  }
}

for (const lang of ['ts', 'js']) {
  const dir = root + '/' + lang;
  generate(dir, '-' + lang);
  fs.copyFileSync('test/requests.cjs', dir + '/requests.test.cjs');
  fs.writeFileSync(dir + '/tsconfig.json', JSON.stringify({
    compilerOptions: {
      target: 'ES2022', module: 'node16', moduleResolution: 'node16',
      types: ['jest'], esModuleInterop: true, strict: true, allowJs: true,
      noUnusedLocals: true, noUnusedParameters: true, outDir: './build', rootDir: '.'
    },
    include: ['*.' + lang]
  }));
  run('node_modules/typescript/bin/tsc', '-p', dir);
  fs.copyFileSync('test/requests.cjs', dir + '/build/requests.test.js');
  run('node_modules/jest/bin/jest.js', '--runInBand', '--config', JSON.stringify({
    rootDir: './' + dir + '/build', testMatch: ['**/*.test.js']
  }));
}
