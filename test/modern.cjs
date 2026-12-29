'use strict';

const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

function run(...args) {
  execFileSync(process.execPath, args, { stdio: 'inherit' });
}

const root = '.generated/modern';
fs.rmSync(root, { force: true, recursive: true });
for (const language of ['ts', 'js']) {
  const dir = root + '/' + language;
  const flags = language === 'ts' ? ['-ts', '--typed'] : ['-js'];
  for (const spec of ['examples/projects.yaml', 'examples/books.json', '.generated/integration/verbs.json']) {
    const args = ['index.js', '-i', spec, '-o', dir, '--vitest', ...flags];
    run(...args);
    run(...args, '--check');
  }
  if (language === 'js') continue;

  fs.copyFileSync('test/transport.ts', dir + '/transport.test.ts');
  // Verify public types, including negative assertions. Widening a model to
  // any/unknown or accidentally dropping a required field must fail compilation.
  fs.writeFileSync(dir + '/consumer.ts', `import type { UpdateProjectRequest, UpdateProjectResponse } from './UpdateProject.service';
import type { ListProjectsResponse } from './ListProjects.service';
import type { RemoveResponse } from './Remove.service';
import { UpdateProjectService as client } from './UpdateProject.service';
export const payload: UpdateProjectRequest = { name: 'Documentation' };
export const result: UpdateProjectResponse = payload;
export const projects: ListProjectsResponse = [result];
export const empty: RemoveResponse = undefined;
// @ts-expect-error a name is required
export const missing: UpdateProjectRequest = {};
// @ts-expect-error archived must be a boolean
export const invalid: ListProjectsResponse = [{ name: 'API', archived: 1 }];
// @ts-expect-error body argument is required
client.patch('42');
client.patch('42', payload).then(response => response.data.name.toUpperCase());
`);
  fs.writeFileSync(dir + '/tsconfig.json', JSON.stringify({
    compilerOptions: {
      target: 'ES2022', module: 'esnext', moduleResolution: 'bundler',
      experimentalDecorators: true, strict: true, noUnusedParameters: true,
      noUnusedLocals: true, types: ['node'], rootDir: '.', outDir: './build',
      verbatimModuleSyntax: true
    },
    angularCompilerOptions: { strictInjectionParameters: true, strictTemplates: true },
    include: ['*.ts']
  }));
  run('node_modules/typescript/bin/tsc', '-p', dir);
}
run('node_modules/vitest/vitest.mjs', 'run', '--config', 'test/vitest.modern.mjs');
