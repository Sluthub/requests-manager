import type { DVRSettings } from '@server/lib/settings';
import { isIPv4, isIPv6 } from 'node:net';
import { domainToASCII } from 'node:url';

type ServiceAddress = Pick<
  DVRSettings,
  'hostname' | 'port' | 'useSsl' | 'baseUrl'
>;

// Administrators may select a LAN service or a container name. Only a host
// belongs in this field; the protocol, port and path have separate owners.
function serviceHost(hostname: string): string {
  if (typeof hostname !== 'string' || /[\s\p{Cc}%/\\?#@]/u.test(hostname)) {
    throw new Error('Invalid Servarr hostname');
  }

  const address =
    hostname.startsWith('[') && hostname.endsWith(']')
      ? hostname.slice(1, -1)
      : hostname;
  if (isIPv6(address)) {
    return `[${address}]`;
  }
  if (isIPv4(hostname)) {
    return hostname;
  }

  const ascii = domainToASCII(hostname);
  if (
    !ascii ||
    isIPv4(ascii) ||
    ascii.length > 254 ||
    !ascii
      .replace(/\.$/, '')
      .split('.')
      .every((label) => /^[a-z0-9_-]{1,63}$/i.test(label))
  ) {
    throw new Error('Invalid Servarr hostname');
  }
  return ascii;
}

function servicePath(path: string): string {
  if (path === '' || path === '/') {
    return '';
  }
  if (typeof path !== 'string' || !path.startsWith('/')) {
    throw new Error('Invalid Servarr path');
  }
  const segments = path.slice(1).replace(/\/$/, '').split('/');
  return segments
    .map((part) => {
      const segment = decodeURIComponent(part);
      if (
        !segment ||
        segment === '.' ||
        segment === '..' ||
        /[%/\\?#\p{Cc}]/u.test(segment)
      ) {
        throw new Error('Invalid Servarr path');
      }
      return '/' + encodeURIComponent(segment);
    })
    .join('');
}

export function serviceUrl(
  { hostname, port, useSsl = false, baseUrl }: ServiceAddress,
  path = ''
): string {
  if (
    typeof useSsl !== 'boolean' ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  ) {
    throw new Error('Invalid Servarr connection settings');
  }
  const scheme = useSsl ? 'https:' : 'http:';
  const url = new URL(`${scheme}//${serviceHost(hostname)}`);
  url.port = String(port);
  url.pathname = servicePath(baseUrl ?? '') + servicePath(path);
  return url.href;
}

export function serviceId(value: number): number {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error('Invalid Servarr identifier');
  }
  return value;
}
