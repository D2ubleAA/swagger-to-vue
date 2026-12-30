'use strict';

const fs = require('fs');
const path = require('path');
const { models } = require('./types');
const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const verbs = new Set(['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace']);

function record(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Expected an object for ' + label);
  }
  return value;
}

// Only resolve document-local pointers, never open files or URLs from a spec.
function resolve(doc, value, label) {
  const seen = new Set();
  while (own(record(value, label), '$ref')) {
    const ref = value.$ref;
    if (typeof ref !== 'string' || !ref.startsWith('#/')) {
      throw new Error('Only local references are supported: ' + ref);
    }
    if (seen.has(ref)) throw new Error('Circular reference: ' + ref);
    seen.add(ref);
    value = doc;
    for (const token of decodeURIComponent(ref.slice(2)).split('/')) {
      const key = token.replace(/~1/g, '/').replace(/~0/g, '~');
      if (!value || !own(value, key)) throw new Error('Missing reference: ' + ref);
      value = value[key];
    }
  }
  return value;
}

function baseUrl(doc, item, op) {
  if (doc.swagger) {
    const scheme = (op.schemes || [])[0] || (doc.schemes || [])[0];
    const host = doc.host || '';
    const prefix = host && !/^[a-z]+:\/\//i.test(host) ? (scheme ? scheme + '://' : '//') : '';
    return prefix + host + (doc.basePath || '');
  }
  for (const level of [op, item, doc]) {
    const server = level.servers && level.servers[0];
    if (server && typeof server.url === 'string') {
      return server.url.replace(/\{([^{}]+)\}/g, (match, name) => {
        const variable = server.variables && server.variables[name];
        if (!variable || !own(variable, 'default')) throw new Error('Missing server variable: ' + name);
        return String(variable.default);
      });
    }
  }
  return '';
}

function identifier(text) {
  const cleaned = text.replace(/[^\p{ID_Continue}$]+/gu, '_');
  return /^[\p{ID_Start}_$]/u.test(cleaned) ? cleaned : '_' + cleaned;
}

function operationName(id, method, route) {
  const fallback = method + route.replace(/[^\p{ID_Continue}]+([\p{ID_Continue}])?/gu,
    (_, char) => char ? char.toUpperCase() : '');
  const name = identifier(id || fallback);
  // Device names are reserved even when followed by a file extension on Windows.
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name) ? '_' + name : name;
}

function parameters(doc, item, op, route, typed) {
  const list = [];
  const keys = new Set();
  // Retain operation-level argument positions, then append inherited parameters.
  for (const source of [op, item]) {
    if (source.parameters === undefined) continue;
    if (!Array.isArray(source.parameters)) throw new Error('Expected an array of parameters');
    for (const entry of source.parameters) {
      const p = resolve(doc, entry, 'parameter');
      if (!p.name || typeof p.name !== 'string') throw new Error('Missing parameter name');
      const location = p.in || 'query';
      const key = JSON.stringify([location, p.name]);
      if (keys.has(key)) continue;
      keys.add(key);
      list.push({ name: p.name, in: location, schema: resolve(doc, p.schema || p, p.name),
        required: (typed || source === op) && (location === 'path' || p.required === true),
        style: p.style, explode: p.explode, collection: p.collectionFormat });
    }
  }
  for (const match of route.match(/\{[^{}]+\}/g) || []) {
    const name = match.slice(1, -1);
    if (!list.some(p => p.in === 'path' && p.name === name)) {
      list.push({ name, in: 'path', required: typed, schema: { type: 'string' } });
    }
  }
  if (op.requestBody) {
    const request = resolve(doc, op.requestBody, 'requestBody');
    const content = request.content || {};
    const mime = Object.keys(content).find(key => /[/+]json\b/.test(key)) || Object.keys(content)[0];
    list.push({ name: 'body', in: 'body', required: typed && request.required, schema: mime && content[mime].schema || {} });
  }
  if (list.filter(p => p.in === 'body').length > 1) throw new Error('Multiple request bodies');
  list.forEach((p, index) => {
    // Prefix bindings to avoid keywords, imports and local names, even in plain JS.
    p.id = 'arg' + index + '_' + identifier(p.name);
    if (!['query', 'header', 'path', 'body', 'formData'].includes(p.in)) {
      console.warn('Unsupported parameter location ' + p.in + ' for ' + p.name + '. Handle it in your HTTP client.');
      p.id = '_' + p.id;
    }
    if (p.in === 'path' && !route.includes('{' + p.name + '}')) {
      throw new Error('Path parameter missing from route: ' + p.name);
    }
  });
  return list;
}

function readYaml(raw) {
  let parser;
  try {
    parser = require.resolve('js-yaml');
  } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error;
    throw new Error('YAML input requires js-yaml. Run npm install --include=optional or use a JSON specification.');
  }
  return require(parser).load(raw);
}

function readOperations(file, options = {}) {
  const ext = path.extname(file).toLowerCase();
  const raw = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  let doc;
  if (ext === '.json') doc = JSON.parse(raw);
  else if (ext === '.yaml' || ext === '.yml') doc = readYaml(raw);
  else throw new Error('Unknown file format. Please provide a .json, .yaml or .yml file.');
  record(doc, 'API document');
  if (String(doc.swagger) !== '2.0' && doc.swagger !== 2 && !/^3(\.|$)/.test(doc.openapi)) {
    throw new Error('Unable to determine Swagger/OpenAPI version. Expected Swagger 2 or OpenAPI 3.');
  }
  const ops = [];
  for (const route of Object.keys(record(doc.paths, 'paths'))) {
    if (route.startsWith('x-')) continue;
    if (!route.startsWith('/')) throw new Error('Invalid API path: ' + route);
    const item = resolve(doc, doc.paths[route], route);
    for (const method of Object.keys(item)) {
      if (!verbs.has(method)) continue;
      const op = record(item[method], method + ' ' + route);
      const name = operationName(op.operationId, method, route);
      const base = (options.base || baseUrl(doc, item, op)).replace(/\/$/, '');
      const params = parameters(doc, item, op, route, options.typed);
      const declarations = options.typed
        ? models(name, params, op.responses, ref => resolve(doc, ref, 'model'))
        : '';
      ops.push({ name, method, route, base, params, declarations,
        swagger: !!doc.swagger, consumes: (op.consumes || doc.consumes || [])[0] });
    }
  }
  return ops;
}

module.exports = { readOperations };
