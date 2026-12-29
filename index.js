#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { name, version } = require('./package.json');
const { readOperations } = require('./lib/openapi');
const { render } = require('./lib/render');

const help = `Usage: ${name} -i api.yaml -o ./services (-ts | -js) [-t]

  -i, --input       Swagger 2 or OpenAPI 3 file (.json, .yaml, .yml)
  -o, --output      Directory for generated services
  -ts, --typescript Generate TypeScript services
  -js, --javascript Generate JavaScript services
  -t, --test        Also generate unit tests
      --typed       Infer TypeScript models for JSON payloads and responses
      --vitest      Generate Vitest tests (implies --test)
      --base-url    Override the server URL for all operations
      --check       Exit 1 for missing or changed files without writing
      --manifest      Track the generated file names in the output directory
      --check-strict  Verify generated contents and detect removed operations
      --dry-run     List expected files without writing
  -v, --version     Print the installed version
  -h, --help        Show this help`;

function options(args) {
  const result = {};
  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '-v': case '--version': return { version: true };
      case '--typed': result.typed = true; break;
      case '--vitest': result.vitest = result.test = true; break;
      case '--dry-run': result.preview = true; break;
      case '--manifest': result.manifest = true; break;
      case '--check-strict': result.check = result.strict = true; break;
      case '--check': result.check = true; break;
      case '--base-url':
        result.base = args[++i];
        if (!result.base || result.base.startsWith('-') || /[?#\s]/.test(result.base)) {
          throw new Error('Provide a base URL or path without a query string or fragment');
        }
        break;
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
  if (result.typed && !result.ts) throw new Error('--typed requires TypeScript (-ts)');
  if (result.manifest && result.check) result.strict = true;
  if (result.preview && result.check) throw new Error('Choose --check or --dry-run');
  return result;
}

// Compare only paths explicitly tracked by this generator. Never delete user files.
function manifestFor(opts, files) {
  const filename = '.' + name + '.json';
  const target = path.join(opts.output, filename);
  const expected = files.map(([file]) => file).sort();
  function protectUntracked(tracked) {
    for (const [file, contents] of files) {
      if (tracked.has(file)) continue;
      const location = path.join(opts.output, file);
      if (!fs.existsSync(location)) continue;
      const item = fs.lstatSync(location);
      if (!item.isFile() || item.nlink !== 1 ||
          fs.readFileSync(location, 'utf8').replace(/\r\n/g, '\n') !== contents) {
        throw new Error('Review untracked file before generation: ' + file);
      }
    }
  }
  const data = JSON.stringify({ generator: name, schema: 1, files: expected }, null, 2) + '\n';
  let stat;
  try {
    stat = fs.lstatSync(target);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (!stat) {
    if (opts.strict) throw new Error('Missing ' + filename + '. Generate once with --manifest.');
    protectUntracked(new Set());
    return [filename, data];
  }
  if (!stat.isFile() || stat.nlink !== 1) throw new Error('Unsafe manifest: ' + filename);
  const old = JSON.parse(fs.readFileSync(target, 'utf8'));
  if (!old || old.generator !== name || old.schema !== 1 || !Array.isArray(old.files) ||
      !old.files.every(file => typeof file === 'string' &&
        /^[\p{ID_Continue}$]+\.service(?:\.(?:spec|test))?\.(?:ts|js)$/u.test(file))) {
    throw new Error('Invalid manifest: ' + filename);
  }
  protectUntracked(new Set(old.files));
  const current = new Set(expected);
  const stale = old.files.filter(file => !current.has(file) && fs.existsSync(path.join(opts.output, file)));
  if (stale.length) {
    throw new Error('Obsolete generated files: ' + stale.join(', ') +
      '. Review them manually, then regenerate with --manifest.');
  }
  return [filename, data];
}

function run(args) {
  const opts = options(args);
  if (opts.version) return console.log(version);
  if (opts.help) return console.log(help);

  console.time('Total generation time');
  const operations = readOperations(opts.input, opts);
  const files = render(operations, opts);
  if (opts.manifest || opts.strict) files.push(manifestFor(opts, files));
  const names = new Set();
  const changed = [];

  // Validate the entire batch before touching any existing files.
  for (const [file, contents] of files) {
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
    if (opts.check && (!stat || fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n') !== contents)) {
      changed.push(file);
    }
  }
  if (opts.preview) {
    for (const [file] of files) console.log(file);
    return;
  }
  if (opts.check) {
    if (changed.length) throw new Error('Missing or outdated: ' + changed.join(', '));
    console.log(files.length + ' generated files up to date');
    return;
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
