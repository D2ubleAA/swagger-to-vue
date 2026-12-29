#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { name } = require('./package.json');
const { readOperations } = require('./lib/openapi');
const { render } = require('./lib/render');

const help = `Usage: ${name} -i api.yaml -o ./services (-ts | -js) [-t]

  -i, --input       Swagger 2 or OpenAPI 3 file (.json, .yaml, .yml)
  -o, --output      Directory for generated services
  -ts, --typescript Generate TypeScript services
  -js, --javascript Generate JavaScript services
  -t, --test        Also generate unit tests
  -h, --help        Show this help`;

function options(args) {
  const result = {};
  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '-h': case '--help': return { help: true };
      case '-i': case '--input': result.input = args[++i]; break;
      case '-o': case '--output': result.output = args[++i]; break;
      case '-t': case '--test': result.test = true; break;
      case '-ts': case '--typescript': result.ts = true; break;
      case '-js': case '--javascript': result.js = true; break;
      default: throw new Error('Unknown parameter: ' + args[i]);
    }
  }
  if (!result.input || !result.output || (!result.ts && !result.js)) {
    throw new Error('Input, output paths, and service type (TypeScript or JavaScript) are required');
  }
  return result;
}

function run(args) {
  const opts = options(args);
  if (opts.help) return console.log(help);

  console.time('Total generation time');
  const operations = readOperations(opts.input);
  const files = render(operations, opts);
  const names = new Set();

  // Validate the entire batch before touching any existing files.
  for (const [file] of files) {
    if (names.has(file.toLowerCase())) throw new Error('Conflicting output file: ' + file);
    names.add(file.toLowerCase());
    const target = path.join(opts.output, file);
    let stat;
    try {
      stat = fs.lstatSync(target);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (stat && (!stat.isFile() || stat.nlink > 1)) {
      throw new Error('Refusing to overwrite a link or non-file: ' + target);
    }
  }
  fs.mkdirSync(opts.output, { recursive: true });
  for (const [file, contents] of files) {
    fs.writeFileSync(path.join(opts.output, file), contents, 'utf8');
    console.log(file + ' generated');
  }
  console.timeEnd('Total generation time');
  console.log('Total services generated: ' + operations.length);
}

try {
  run(process.argv.slice(2));
} catch (error) {
  console.error(name + ': ' + error.message);
  console.error(help);
  process.exitCode = 1;
}
