'use strict';

const { quote } = require('./request');

function jsonSchema(content) {
  const match = Object.keys(content || {}).find(key => /[/+]json\b/i.test(key));
  return match && content[match].schema;
}

// Convert a bounded projection of the schema. Recursive edges and unmodelled
// shapes stay unknown so that generated clients never assume an arbitrary type.
function toType(schema, dereference, direction) {
  const stack = new Set();
  let budget = 1000;

  function visit(raw) {
    if (!raw || typeof raw !== 'object' || --budget < 0 || stack.size >= 24) return 'unknown';
    const node = dereference(raw);
    if (stack.has(node)) return 'unknown';
    stack.add(node);
    const type = format(node);
    stack.delete(node);
    return node.nullable === true || node['x-nullable'] === true ? '(' + type + ' | null)' : type;
  }

  function format(node) {
    if (Object.prototype.hasOwnProperty.call(node, 'const')) return literal(node.const);
    if (Array.isArray(node.enum) && node.enum.length) return '(' + node.enum.map(literal).join(' | ') + ')';
    for (const key of ['oneOf', 'anyOf', 'allOf']) {
      if (Array.isArray(node[key]) && node[key].length) {
        const members = node[key].map(visit);
        if (node.properties) members.push(objectType(node));
        return '(' + members.join(key === 'allOf' ? ' & ' : ' | ') + ')';
      }
    }
    if (Array.isArray(node.type)) {
      return '(' + node.type.map(type => visit({ ...node, type })).join(' | ') + ')';
    }
    switch (node.type) {
      case 'boolean': case 'string': case 'null': return node.type;
      case 'integer': case 'number': return 'number';
      case 'array': return 'Array<' + visit(node.items) + '>';
      case 'object': return objectType(node);
      default: return node.properties ? objectType(node) : 'unknown';
    }
  }

  function objectType(node) {
    const required = new Set(Array.isArray(node.required) ? node.required : []);
    const fields = [];
    for (const [key, child] of Object.entries(node.properties || {})) {
      const field = child && typeof child === 'object' ? dereference(child) : {};
      if ((direction === 'request' && field.readOnly) || (direction === 'response' && field.writeOnly)) continue;
      fields.push(quote(key) + (required.has(key) ? ': ' : '?: ') + visit(child));
    }
    if (fields.length) return '{ ' + fields.join('; ') + ' }';
    return 'Record<string, ' + visit(node.additionalProperties) + '>';
  }

  function literal(value) {
    return value !== null && typeof value === 'object' ? 'unknown' : quote(value);
  }

  return visit(schema);
}

// Derive a small example for generated unit tests without copying examples,
// defaults or credentials from the input document.
function testValue(schema, dereference) {
  let remaining = 128;
  function sample(raw, depth) {
    if (!raw || typeof raw !== 'object' || depth > 10 || --remaining < 0) return null;
    const node = dereference(raw);
    if (node.const !== undefined) return node.const;
    if (Array.isArray(node.enum)) return node.enum[0];
    if (node.allOf) return Object.assign(Object.create(null), ...node.allOf.map(item => sample(item, depth + 1)));
    if (node.oneOf || node.anyOf) return sample((node.oneOf || node.anyOf)[0], depth + 1);
    const type = Array.isArray(node.type) ? node.type.find(t => t !== 'null') : node.type;
    if (type === 'string') return 'sample';
    if (type === 'boolean') return false;
    if (type === 'integer' || type === 'number') return 1;
    if (type === 'null') return null;
    if (type === 'array') return [];
    const value = Object.create(null);
    const fields = node.properties || {};
    for (const key of node.required || []) {
      if (!Object.prototype.hasOwnProperty.call(fields, key)) continue;
      const child = fields[key];
      if (child && typeof child === 'object' && dereference(child).readOnly) continue;
      value[key] = sample(child, depth + 1);
    }
    return value;
  }
  return sample(schema, 0);
}

function models(name, params, responses, dereference) {
  const types = [];
  const body = params.find(p => p.in === 'body');
  if (body) {
    body.example = testValue(body.schema, dereference);
    body.model = name + 'Request';
    types.push('export type ' + body.model + ' = ' + toType(body.schema, dereference, 'request') + ';');
  }
  const success = Object.keys(responses || {}).filter(status => /^2(\d\d|XX)$/i.test(status));
  const alternatives = success.map(status => {
    if (status === '204' || status === '205') return 'void';
    const response = dereference(responses[status]);
    return toType(response.schema || jsonSchema(response.content), dereference, 'response');
  });
  const result = Array.from(new Set(alternatives)).join(' | ') || 'unknown';
  types.push('export type ' + name + 'Response = ' + result + ';');
  return types.join('\n') + '\n\n';
}

module.exports = { models };
