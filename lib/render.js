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
  lines.push(`return axios.${verb}${ts ? '<any>' : ''}(${args.join(', ')});`);
  return `import axios from 'axios';

export const ${op.name}Service = {
  ${op.method}: function(${signature(op.params, ts)})${ts ? ': Promise<any>' : ''} {
    ${lines.join('\n    ')}
  }
};
`;
}

function spec(op, ts) {
  const { args, url } = fixture(op);
  const name = op.name + 'Service';
  const verb = op.method === 'trace' ? 'request' : op.method;
  const mock = 'axios.' + verb;
  const target = 'send.mock.calls[0][0]' + (verb === 'request' ? '.url' : '');
  return `import { ${name} } from './${op.name}.service';
import axios from 'axios';

jest.mock('axios');

describe('${name}', () => {
  test('sends ${op.method.toUpperCase()} and returns the Axios response', async () => {
    const send = ${mock}${ts ? ' as jest.MockedFunction<typeof ' + mock + '>' : ''};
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
    if (options.test) files.push([op.name + '.service.test' + ext, spec(op, options.ts)]);
  }
  return files;
}

module.exports = { render };
