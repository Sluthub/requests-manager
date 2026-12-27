import ExternalAPI from '@server/api/externalapi';
import type { AxiosRequestConfig } from 'axios';
import assert from 'node:assert/strict';
import { it } from 'node:test';

class FixtureAPI extends ExternalAPI {
  public readonly requests: AxiosRequestConfig[] = [];

  constructor(base = 'https://service.invalid/prefix') {
    super(base, {});
    this.axios.defaults.adapter = async (config) => {
      this.requests.push(config);
      return {
        config,
        data: this.axios.getUri(config),
        status: 200,
        statusText: 'OK',
        headers: {},
      };
    };
  }

  public read(path: string, config?: AxiosRequestConfig) {
    return this.get<string>(path, config);
  }

  public write(path: string) {
    return this.post<string>(path, { value: 'sample' });
  }

  public rolling(path: string) {
    return this.getRolling<string>(path);
  }

  public direct(path: string, config?: AxiosRequestConfig) {
    return this.axios.get(path, config);
  }
}

it('retains the configured service prefix, query and redirect policy', async () => {
  const api = new FixtureAPI();
  assert.equal(
    await api.read('/list?type=movie', { params: { page: 2 } }),
    'https://service.invalid/prefix/list?type=movie&page=2'
  );
  assert.equal(
    await api.write('/items'),
    'https://service.invalid/prefix/items'
  );
  assert.equal(await api.rolling('/'), 'https://service.invalid/prefix/');
  await api.direct('/status', { maxRedirects: 2, allowAbsoluteUrls: true });
  for (const request of api.requests) {
    assert.equal(request.maxRedirects, 0);
    assert.equal(request.allowAbsoluteUrls, false);
  }
});

it('rejects non-service destinations before the adapter is invoked', async () => {
  const api = new FixtureAPI();
  await assert.rejects(api.read('https://other.invalid/list'));
  await assert.rejects(api.write('//other.invalid/list'));
  await assert.rejects(api.rolling('/../list'));
  await assert.rejects(
    api.direct('/status', { baseURL: 'https://other.invalid' })
  );
  await assert.rejects(
    api.direct('/status', { headers: { Host: 'other.invalid' } })
  );
  assert.equal(api.requests.length, 0);
});
