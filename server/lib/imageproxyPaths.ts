import sharp from 'sharp';

export async function imageExtension(bytes: Buffer, contentType: string) {
  const type = contentType.split(';')[0].trim().toLowerCase();
  const { format, width, height, compression } = await sharp(bytes, {
    limitInputPixels: 64_000_000,
  }).metadata();
  if (width && height) {
    if (format === 'jpeg' && (type === 'image/jpeg' || type === 'image/jpg'))
      return 'jpg';
    if (format === 'png' && type === 'image/png') return 'png';
    if (format === 'webp' && type === 'image/webp') return 'webp';
    if (format === 'gif' && type === 'image/gif') return 'gif';
    if (format === 'heif' && compression === 'av1' && type === 'image/avif')
      return 'avif';
  }
  throw new Error('Unsupported or mismatched image format');
}

const gravatar = 'https://gravatar.com';

const tmdb = 'https://image.tmdb.org';
const tvdb = 'https://artworks.thetvdb.com';

function artworkPath(input: string) {
  // TMDB transforms can include parentheses and commas. Some callers
  // append an already slash-prefixed poster to the size directory.
  if (!input.startsWith('/') || input.startsWith('//'))
    throw new Error('Invalid artwork path');
  const parts = input
    .slice(1)
    .split('/')
    .filter(Boolean)
    .map(decodeURIComponent);
  if (
    !parts.length ||
    parts.some(
      (part) => !/^[\w(), .-]+$/.test(part) || part === '.' || part === '..'
    )
  ) {
    throw new Error('Invalid artwork segment');
  }
  return parts.map((part) => encodeURIComponent(part)).join('/');
}

export function imageRequest(
  input: string,
  cdn: string,
  mediaServer: () => string
) {
  if (cdn === tmdb && input.startsWith('/t/p/')) {
    return { baseURL: tmdb, resource: '/t/p/' + artworkPath(input.slice(4)) };
  }
  if (cdn === tvdb) {
    return { baseURL: tvdb, resource: '/' + artworkPath(input) };
  }
  if (cdn) throw new Error('Invalid artwork provider or path');

  const avatar =
    /^https:\/\/gravatar\.com\/avatar\/([a-f0-9]{32})\?default=mm&size=200$/.exec(
      input
    );
  if (avatar) {
    return {
      baseURL: gravatar,
      resource: '/avatar/' + encodeURIComponent(avatar[1]),
      params: { default: 'mm', size: 200 },
    };
  }

  // Rebuild the avatar endpoint from the administrator's server URL. Never
  // use the input's authority, base path or arbitrary query parameters.
  const configured = mediaServer();
  const server = new URL(configured);
  if (
    !['http:', 'https:'].includes(server.protocol) ||
    server.username ||
    server.password ||
    server.search ||
    server.hash ||
    !input.startsWith(configured + '/')
  ) {
    throw new Error('Invalid media server');
  }
  const suffix = input.slice(configured.length);
  const baseURL = server.origin;
  const prefix = server.pathname.replace(/\/+$/, '');
  const jellyfin = /^\/UserImage\?UserId=([a-f0-9-]{32,36})$/i.exec(suffix);
  if (jellyfin)
    return {
      baseURL,
      resource: prefix + '/UserImage',
      params: { UserId: jellyfin[1] },
    };
  const emby =
    /^\/Users\/([a-f0-9-]{32,36})\/Images\/Primary\?quality=90$/i.exec(suffix);
  if (emby)
    return {
      baseURL,
      resource:
        prefix + '/Users/' + encodeURIComponent(emby[1]) + '/Images/Primary',
      params: { quality: 90 },
    };
  throw new Error('Invalid avatar endpoint');
}

export function imageRedirectAllowed(
  origin: string,
  destination: { protocol?: string; hostname?: string; port?: string | number }
) {
  const expected = new URL(origin);
  const { protocol, hostname, port } = destination;
  const defaultPort = protocol === 'https:' ? '443' : '80';
  if (
    protocol !== expected.protocol ||
    String(port || defaultPort) !== (expected.port || defaultPort)
  ) {
    return false;
  }
  return (
    hostname === expected.hostname ||
    (origin === gravatar &&
      (hostname === 'secure.gravatar.com' || hostname === 'www.gravatar.com'))
  );
}

// Reserve a bounded header so cache maintenance can inspect expiry without
// loading the entire image. Legacy entries keep these fields in their name.
export const cacheHeaderSize = 256;
export const cacheEntry = 'image.bin';

export function cacheMetadata(value: string) {
  if (!/^\d{1,16}\.\d{1,16}\.[\w-]{0,160}\.[\w-]{0,32}$/.test(value)) {
    throw new Error('Invalid image cache metadata');
  }
  const [age, expiry, etag, extension] = value.split('.');
  const maxAge = Number(age);
  const expireAt = Number(expiry);
  if (!Number.isSafeInteger(maxAge) || !Number.isSafeInteger(expireAt)) {
    throw new Error('Invalid image expiry');
  }
  return { maxAge, expireAt, etag, extension };
}

export function cacheHeader(
  maxAge: number,
  expireAt: number,
  etag: string,
  extension: string
) {
  const value = [maxAge, expireAt, etag, extension].join('.');
  cacheMetadata(value);
  return Buffer.from(value.padEnd(cacheHeaderSize), 'ascii');
}

export function readCacheMetadata(file: string, data: Buffer) {
  if (file !== cacheEntry) return cacheMetadata(file);
  if (data.length < cacheHeaderSize) throw new Error('Incomplete image header');
  return cacheMetadata(data.toString('utf8', 0, cacheHeaderSize).trimEnd());
}
