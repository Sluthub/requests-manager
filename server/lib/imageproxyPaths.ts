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

// Artwork uses a fixed CDN. Only the avatar proxy (no CDN) accepts an
// absolute URL, from Gravatar or the configured Jellyfin/Emby service.
export function imageRequest(
  input: string,
  cdn: string,
  mediaServer: () => string
) {
  const parsed = new URL(input, cdn || undefined);
  const baseURL =
    cdn ||
    (parsed.origin === gravatar ? gravatar : new URL(mediaServer()).origin);
  if (
    (cdn && !input.startsWith('/')) ||
    parsed.origin !== baseURL ||
    !['http:', 'https:'].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password ||
    parsed.pathname.startsWith('//')
  ) {
    throw new Error('Invalid image destination');
  }
  return {
    baseURL,
    resource: parsed.pathname.slice(1) + parsed.search,
  };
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
