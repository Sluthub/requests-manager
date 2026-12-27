import { basename, join } from 'node:path';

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
    resource: parsed.pathname + parsed.search,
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

export function imageCacheFile(
  dir: string,
  maxAge: number,
  expireAt: number,
  etag: string,
  extension: string
) {
  const name = `${maxAge}.${expireAt}.${etag}.${extension}`;
  if (
    !/^\d{1,16}\.\d{1,16}\.[\w-]{0,160}\.[\w-]{0,32}$/.test(name) ||
    basename(name) !== name
  ) {
    throw new Error('Invalid image cache metadata');
  }
  return join(dir, basename(name));
}
