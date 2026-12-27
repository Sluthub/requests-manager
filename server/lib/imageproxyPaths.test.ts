import assert from 'node:assert/strict';
import { it } from 'node:test';
import sharp from 'sharp';
import {
  cacheEntry,
  cacheHeader,
  cacheHeaderSize,
  imageExtension,
  imageRedirectAllowed,
  imageRequest,
  readCacheMetadata,
} from './imageproxyPaths';

const cdn = 'https://image.tmdb.org';
const media = () => 'http://library.example:8096/jellyfin';

it('keeps artwork on the configured CDN and preserves nested avatar paths', () => {
  const id = 'a'.repeat(32);
  assert.deepEqual(imageRequest('/t/p/w500/title art.jpg', cdn, media), {
    baseURL: cdn,
    resource: '/t/p/w500/title%20art.jpg',
  });
  assert.equal(
    imageRequest(
      '/t/p/w780_filter(duotone,ffffff,bababa)//logo.png',
      cdn,
      media
    ).resource,
    '/t/p/w780_filter(duotone%2Cffffff%2Cbababa)/logo.png'
  );
  assert.equal(
    imageRequest(
      '/banners/episodes/42/poster.jpg',
      'https://artworks.thetvdb.com',
      media
    ).resource,
    '/banners/episodes/42/poster.jpg'
  );
  assert.deepEqual(
    imageRequest(media() + '/UserImage?UserId=' + id, '', media),
    {
      baseURL: 'http://library.example:8096',
      resource: '/jellyfin/UserImage',
      params: { UserId: id },
    }
  );
  assert.deepEqual(
    imageRequest(
      media() + '/Users/' + id + '/Images/Primary?quality=90',
      '',
      media
    ),
    {
      baseURL: 'http://library.example:8096',
      resource: '/jellyfin/Users/' + id + '/Images/Primary',
      params: { quality: 90 },
    }
  );
  assert.deepEqual(
    imageRequest(
      'https://gravatar.com/avatar/' + id + '?default=mm&size=200',
      '',
      media
    ),
    {
      baseURL: 'https://gravatar.com',
      resource: '/avatar/' + id,
      params: { default: 'mm', size: 200 },
    }
  );
  assert.throws(() => imageRequest(media() + '/other', '', media));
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

it('round trips image headers and preserves legacy expiration', () => {
  const header = cacheHeader(60, 1700000000000, 'W42', 'jpg');
  const bytes = Buffer.from([0, 10, 255]);
  const entry = Buffer.concat([header, bytes]);
  const metadata = readCacheMetadata(cacheEntry, entry);
  assert.deepEqual(metadata, {
    maxAge: 60,
    expireAt: 1700000000000,
    etag: 'W42',
    extension: 'jpg',
  });
  assert.deepEqual(entry.subarray(cacheHeaderSize), bytes);
  assert.deepEqual(
    readCacheMetadata('60.1700000000000.W42.jpg', bytes),
    metadata
  );
  assert.throws(() => readCacheMetadata(cacheEntry, bytes));
  assert.throws(() => cacheHeader(60, 123, 'folder/item', 'jpg'));
  assert.throws(() => cacheHeader(60, 123, 'tag', 'two.parts'));
});

it('checks image metadata against the media type before caching', async () => {
  const png = await sharp({
    create: { width: 1, height: 1, channels: 3, background: 'white' },
  })
    .png()
    .toBuffer();
  assert.equal(await imageExtension(png, 'image/png; charset=binary'), 'png');
  await assert.rejects(imageExtension(png, 'image/jpeg'));
  await assert.rejects(imageExtension(Buffer.from('no image'), 'image/png'));
});
