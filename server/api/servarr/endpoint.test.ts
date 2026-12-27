import assert from 'node:assert/strict';
import { it } from 'node:test';
import { serviceId, serviceUrl } from './endpoint';

const service = { hostname: 'media_server', port: 7878, useSsl: false };

it('keeps the configured service, API prefix and UI path separate', () => {
  assert.equal(
    serviceUrl({ ...service, baseUrl: '/media/radarr/' }, '/api/v3'),
    'http://media_server:7878/media/radarr/api/v3'
  );
  assert.equal(
    serviceUrl(
      { ...service, hostname: '192.168.10.3', useSsl: true },
      '/movie/a film'
    ),
    'https://192.168.10.3:7878/movie/a%20film'
  );
  for (const hostname of ['fd00::7', '[fd00::7]']) {
    assert.equal(
      serviceUrl({ ...service, hostname }, '/api/v3'),
      'http://[fd00::7]:7878/api/v3'
    );
  }
});

it('rejects malformed hosts, ports and non-path URL bases', () => {
  for (const hostname of [
    '',
    'media:80',
    'media/extra',
    'user@media',
    'media name',
    '127.1',
  ]) {
    assert.throws(() => serviceUrl({ ...service, hostname }), /hostname/);
  }
  for (const port of [0, -1, 1.5, 65536, NaN]) {
    assert.throws(() => serviceUrl({ ...service, port }), /settings/);
  }
  for (const baseUrl of [
    'media',
    '//media',
    '/..',
    '/media?view',
    '/a%2fb',
    '/%2e',
  ]) {
    assert.throws(() => serviceUrl({ ...service, baseUrl }), /path/);
  }
});

it('accepts only positive integer identifiers', () => {
  assert.equal(serviceId(17), 17);
  for (const value of [
    0,
    -1,
    0.1,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    assert.throws(() => serviceId(value), /identifier/);
  }
});
