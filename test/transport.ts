import { createServer } from 'node:http';
import { once } from 'node:events';
import { expect, test } from 'vitest';
import { GetProjectService } from './GetProject.service';
import { UpdateProjectService } from './UpdateProject.service';
import axios from 'axios';

// Exercise the real transport. All requests are redirected to an ephemeral
// loopback port before leaving the client.
test('sends and receives JSON over HTTP, including a non-2xx response', async () => {
  const events: Array<{ method?: string; url?: string; trace?: string | string[]; body: string }> = [];
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    events.push({ method: req.method, url: req.url, body, trace: req.headers['x-trace'] });
    res.writeHead(req.url?.endsWith('/missing') ? 404 : 200, { 'Content-Type': 'application/json' });
    res.end(body || '{"name":"Project"}');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No test port');
  const local = (url: string) => {
    const target = new URL(url);
    expect(target.origin).toBe('https://api.example.com');
    return 'http://127.0.0.1:' + address.port + target.pathname + target.search;
  };
  const interceptor = axios.interceptors.request.use(config => {
    config.url = local(config.url || '');
    config.proxy = false;
    return config;
  });
  const get = async (...args: Parameters<typeof GetProjectService.get>) =>
    (await GetProjectService.get(...args)).data;
  const patch = async (...args: Parameters<typeof UpdateProjectService.patch>) =>
    (await UpdateProjectService.patch(...args)).data;
  try {
    expect(await get('a/b', ['one', 'a+ñ'], 'trace')).toEqual({ name: 'Project' });
    expect(events[0]).toMatchObject({
      method: 'GET', url: '/v1/projects/a%2Fb?tag=one&tag=a%2B%C3%B1', trace: 'trace'
    });
    const data = { name: 'Edición', archived: false };
    expect(await patch('42', data)).toEqual(data);
    expect(events[1].method).toBe('PATCH');
    expect(JSON.parse(events[1].body)).toEqual(data);
    await expect(get('missing')).rejects.toMatchObject({ response: { status: 404 } });
    expect(events).toHaveLength(3);
  } finally {
    axios.interceptors.request.eject(interceptor);
    server.close();
    server.closeAllConnections();
    await once(server, 'close');
  }
});
