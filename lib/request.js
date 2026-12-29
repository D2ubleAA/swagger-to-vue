'use strict';

const quote = value => JSON.stringify(value).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

function typeOf(schema) {
  switch (schema.type) {
    case 'integer': case 'number': return 'number';
    case 'boolean': return 'boolean';
    case 'string': return 'string';
    case 'array': return 'Array<' + typeOf(schema.items || {}) + '>';
    default: return 'unknown';
  }
}

function signature(params, ts) {
  const lastRequired = params.reduce((last, p, i) => p.required ? i : last, -1);
  return params.map((p, index) => {
    if (!ts) return p.id;
    const optional = !p.required && index > lastRequired;
    const type = p.model || typeOf(p.schema);
    return p.id + (optional ? '?: ' : ': ') + type + (!p.required && !optional ? ' | undefined' : '');
  }).join(', ');
}

function sample(schema) {
  switch (schema.type) {
    case 'integer': case 'number': return 1;
    case 'boolean': return true;
    case 'array': return [sample(schema.items || {})];
    case 'file': return 'file';
    case 'object': return {};
    default: return 'sample';
  }
}

function pathExpression(op, start) {
  return [start, ...op.route.split(/(\{[^{}]+\})/g).filter(Boolean).map(part => {
    if (!/^\{[^{}]+\}$/.test(part)) return quote(part);
    const p = op.params.find(param => param.in === 'path' && param.name === part.slice(1, -1));
    return 'encodeURIComponent(String(' + p.id + '))';
  })].join(' + ');
}

function fixture(op) {
  const args = op.params.map(p => sample(p.schema));
  const path = op.route.replace(/\{([^{}]+)\}/g, (_, key) => {
    const index = op.params.findIndex(p => p.in === 'path' && p.name === key);
    return encodeURIComponent(String(args[index]));
  });
  return { args: args.map((value, i) => op.params[i].model
    ? quote(op.params[i].example)
    : quote(value)).join(', '), url: quote(op.base + path) };
}

function separator(p, swagger) {
  if (p.style === 'pipeDelimited') return '|';
  if (p.style === 'spaceDelimited') return ' ';
  if (p.collection === 'multi') return null;
  if (p.collection === 'ssv') return ' ';
  if (p.collection === 'tsv') return '\t';
  if (p.collection === 'pipes') return '|';
  return swagger || p.explode === false ? ',' : null;
}

function appendQuery(p, swagger) {
  const id = p.id;
  const prefix = 'query.push(' + quote(encodeURIComponent(p.name) + '=') + ' + ';
  const guard = 'if (' + id + ' != null) ';
  if (p.schema.type === 'array') {
    const sep = separator(p, swagger);
    if (sep === null) {
      return guard + 'for (const value of ' + id + ') ' + prefix + 'encodeURIComponent(String(value)));';
    }
    return guard + prefix + id + '.map(value => encodeURIComponent(String(value))).join(' + quote(sep === ',' ? ',' : encodeURIComponent(sep)) + '));';
  }
  if (p.schema.type === 'object') {
    const key = p.style === 'deepObject' ? quote(p.name + '[') + ' + key + "]"' : 'key';
    if (p.explode === false) {
      return guard + prefix + 'Object.entries(' + id + ').map(([k, v]) => encodeURIComponent(k) + "," + encodeURIComponent(String(v))).join(","));';
    }
    return guard + 'for (const [key, value] of Object.entries(' + id + ')) query.push(encodeURIComponent(' + key + ') + "=" + encodeURIComponent(String(value)));';
  }
  return guard + prefix + 'encodeURIComponent(String(' + id + ')));';
}

function request(op, start, ts) {
  const query = op.params.filter(p => p.in === 'query');
  const headers = op.params.filter(p => p.in === 'header');
  const forms = op.params.filter(p => p.in === 'formData');
  const payload = op.params.find(p => p.in === 'body');
  const lines = [(query.length ? 'let' : 'const') + ' url = ' + pathExpression(op, start) + ';'];
  if (query.length) {
    lines.push('const query' + (ts ? ': string[]' : '') + ' = [];');
    for (const p of query) lines.push(appendQuery(p, op.swagger));
    lines.push('if (query.length) url += "?" + query.join("&");');
  }
  if (headers.length) {
    lines.push('const headers' + (ts ? ': Record<string, string>' : '') + ' = Object.create(null);');
    for (const p of headers) {
      lines.push('if (' + p.id + ' != null) headers[' + quote(p.name) + '] = String(' + p.id + ');');
    }
  }
  if (forms.length) {
    const form = op.consumes === 'application/x-www-form-urlencoded' ? 'URLSearchParams' : 'FormData';
    lines.push('const form = new ' + form + '();');
    for (const p of forms) {
      const arg = p.schema.type === 'file' && form === 'FormData' ? p.id + (ts ? ' as Blob' : '') : 'String(' + p.id + ')';
      lines.push('if (' + p.id + ' != null) form.append(' + quote(p.name) + ', ' + arg + ');');
    }
  }
  return { lines, headers: headers.length > 0, body: forms.length ? 'form' : payload && payload.id };
}

module.exports = { quote, signature, request, fixture };
