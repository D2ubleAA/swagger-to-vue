const axios = require('axios').default;
const { ref } = require('vue');
const { GetProjectService } = require('./GetProject.service');
const { UpdateProjectService } = require('./UpdateProject.service');
const { LookUpService } = require('./LookUp.service');
const { RemoveService } = require('./Remove.service');
const { SearchService } = require('./Search.service');

beforeEach(() => {
  axios.defaults.adapter = async config => ({
    data: { name: 'Roadmap' }, status: 200, statusText: 'OK', headers: {}, config
  });
});

test('encodes path segments, repeated query values and headers', async () => {
  const response = await GetProjectService.get('a/ñ', ['a+b', 'x& y'], '42');
  const current = ref(response.data);
  expect(current.value.name).toBe('Roadmap');
  expect(response.config.url).toBe('https://api.example.com/v1/projects/a%2F%C3%B1?tag=a%2Bb&tag=x%26%20y');
  expect(response.config.headers.get('X-Trace')).toBe('42');
});

test('omits absent values and propagates rejections', async () => {
  const { config } = await GetProjectService.get('42');
  expect(config.url).toBe('https://api.example.com/v1/projects/42');
  expect(config.headers.has('X-Trace')).toBe(false);
  axios.defaults.adapter = async () => { throw new Error('offline'); };
  await expect(GetProjectService.get('42')).rejects.toThrow('offline');
});

test('sends the body as JSON', async () => {
  const body = { name: 'New' };
  const { config } = await UpdateProjectService.patch('42', body);
  expect(config.method).toBe('patch');
  expect(config.data).toBe(JSON.stringify(body));
});

test('preserves zero, false, array separators and inherited arguments', async () => {
  const { config } = await LookUpService.get(0, ['a,b', 'c'], false, 'a b');
  expect(config.url).toBe('https://library.example.com/api/books/a%20b?limit=0&include=a%2Cb,c&cached=false');
});

test('keeps DELETE bodies', async () => {
  const body = { reason: 'duplicate' };
  const { config } = await RemoveService.delete(body, '123');
  expect(config.data).toBe(JSON.stringify(body));
});

test('keeps object keys separate from headers and request bodies', async () => {
  const { config } = await SearchService.post({ q: 'a/b' }, undefined, 'example');
  expect(config.url).toBe('/search?filter%5Bq%5D=a%2Fb');
  expect(config.headers.get('X-Api-Key')).toBe('example');
  expect(config.data).toBeUndefined();
});
