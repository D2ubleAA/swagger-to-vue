'use strict';

const { quote, signature, request, fixture } = require('./request');

function service(op, ts) {
  const { lines, body, headers } = request(op, quote(op.base), ts);
  const options = headers ? ['headers'] : [];
  const verb = op.method === 'trace' ? 'request' : op.method;
  const args = ['url'];
  if (verb === 'request') {
    args.pop();
    options.push("method: 'TRACE'", 'url');
  }
  if (['post', 'put', 'patch'].includes(verb)) {
    if (body || headers) args.push(body || 'undefined');
  } else if (body) options.push('data: ' + body);
  if (options.length) args.push('{ ' + options.join(', ') + ' }');
  const response = op.declarations ? op.name + 'Response' : 'any';
  const returns = op.declarations ? ': Promise<AxiosResponse<' + response + '>>' : ts ? ': Promise<any>' : '';
  const imports = op.declarations ? "\nimport type { AxiosResponse } from 'axios';" : '';
  lines.push(`return axios.${verb}${ts ? '<' + response + '>' : ''}(${args.join(', ')});`);
  return `import axios from 'axios';${imports}

${op.declarations}export const ${op.name}Service = {
  ${op.method}: function(${signature(op.params, ts)})${returns} {
    ${lines.join('\n    ')}
  }
};
`;
}

function spec(op, ts, vitest) {
  const { args, url } = fixture(op);
  const name = op.name + 'Service';
  const verb = op.method === 'trace' ? 'request' : op.method;
  const mock = 'axios.' + verb;
  const target = 'send.mock.calls[0][0]' + (verb === 'request' ? '.url' : '');
  const runner = vitest ? "import { describe, expect, test, vi } from 'vitest';\n" : '';
  const send = vitest
    ? 'vi.mocked(' + mock + ')'
    : mock + (ts ? ' as jest.MockedFunction<typeof ' + mock + '>' : '');
  return `${runner}import { ${name} } from './${op.name}.service';
import axios from 'axios';

${vitest ? 'vi' : 'jest'}.mock('axios');

describe('${name}', () => {
  test('sends ${op.method.toUpperCase()} and returns the Axios response', async () => {
    const send = ${send};
    const data = { result: 'sample' };
    send.mockResolvedValue({ data });
    const response = await ${name}.${op.method}(${args});
    expect(send).toHaveBeenCalledTimes(1);
    expect(String(${target}).split('?')[0]).toBe(${url});
    expect(response.data).toEqual(data);
  });
});
`;
}

function render(operations, options) {
  const files = [];
  const ext = options.ts ? '.ts' : '.js';
  for (const op of operations) {
    files.push([op.name + '.service' + ext, service(op, options.ts)]);
    if (options.test) files.push([op.name + '.service.test' + ext, spec(op, options.ts, options.vitest)]);
  }
  return files;
}

module.exports = { render };
