import assert from 'node:assert/strict';
import { join } from 'node:path';
import { it } from 'node:test';
import {
  imageCacheFile,
  imageRedirectAllowed,
  imageRequest,
} from './imageproxyPaths';

const cdn = 'https://image.tmdb.org';
const media = () => 'http://library.example:8096/jellyfin';

it('keeps artwork on the configured CDN and preserves nested avatar paths', () => {
  assert.deepEqual(imageRequest('/t/p/w500/title art.jpg', cdn, media), {
    baseURL: cdn,
    resource: '/t/p/w500/title%20art.jpg',
  });
  assert.deepEqual(imageRequest(`${media()}/UserImage?UserId=123`, '', media), {
    baseURL: 'http://library.example:8096',
    resource: '/jellyfin/UserImage?UserId=123',
  });
  assert.equal(
    imageRequest('https://gravatar.com/avatar/123?size=200', '', media).baseURL,
    'https://gravatar.com'
  );
  assert.throws(() =>
    imageRequest('https://other.example/poster.jpg', '', media)
  );
  assert.throws(() => imageRequest('//other.example/poster.jpg', cdn, media));
});

it('allows redirects only within a provider and on the expected port', () => {
  assert.equal(imageRedirectAllowed(cdn, new URL('/original', cdn)), true);
  assert.equal(
    imageRedirectAllowed(cdn, new URL('https://image.tmdb.org:8443')),
    false
  );
  assert.equal(
    imageRedirectAllowed(cdn, new URL('https://other.example')),
    false
  );
  assert.equal(
    imageRedirectAllowed(
      'https://gravatar.com',
      new URL('https://secure.gravatar.com')
    ),
    true
  );
});

it('retains the cache name format and refuses non-component metadata', () => {
  assert.equal(
    imageCacheFile('cache', 60, 1700000000000, 'W42', 'jpg'),
    join('cache', '60.1700000000000.W42.jpg')
  );
  assert.equal(
    imageCacheFile('cache', 60, 123, '', ''),
    join('cache', '60.123..')
  );
  assert.throws(() => imageCacheFile('cache', 60, 123, 'folder/item', 'jpg'));
  assert.throws(() => imageCacheFile('cache', 60, 123, 'tag', 'two.parts'));
});
