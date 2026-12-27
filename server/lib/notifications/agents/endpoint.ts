import axios from 'axios';

type Provider = 'discord' | 'slack' | 'gotify' | 'ntfy';

function parseEndpoint(value: unknown): URL | undefined {
  if (
    typeof value !== 'string' ||
    !/^https?:\/\/[^/]/i.test(value) ||
    /[\s\\#\p{Cc}]/u.test(value) ||
    !URL.canParse(value)
  ) {
    return;
  }
  const url = new URL(value);
  if (!url.username && !url.password) {
    return url;
  }
}

// Private services and custom relays are selected by saving the admin settings.
// A test may change message fields, but cannot select a new custom destination.
export function notificationEndpoint(
  provider: Provider,
  requested: unknown,
  saved: unknown
): URL | undefined {
  const url = parseEndpoint(requested);
  if (!url) {
    return;
  }

  const configured = parseEndpoint(saved);
  if (configured && configured.href === url.href) {
    return configured;
  }

  if (provider === 'ntfy' && url.href === 'https://ntfy.sh/') {
    return new URL('https://ntfy.sh/');
  }

  let origins: string[];
  if (
    provider === 'discord' &&
    /^\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w.-]+\/?$/.test(url.pathname)
  ) {
    origins = [
      'https://discord.com',
      'https://discordapp.com',
      'https://canary.discord.com',
      'https://ptb.discord.com',
    ];
  } else if (
    provider === 'slack' &&
    /^\/(?:services|triggers)\/[\w-]+\/[\w-]+\/[\w-]+$/.test(url.pathname)
  ) {
    origins = ['https://hooks.slack.com', 'https://hooks.slack-gov.com'];
  } else {
    return;
  }
  const origin = origins.find((allowed) => allowed === url.origin);
  if (!origin) {
    return;
  }
  const endpoint = new URL(origin);
  endpoint.pathname = url.pathname;
  endpoint.search = url.search;
  return endpoint;
}

export async function postNotification(
  provider: Provider,
  requested: string,
  saved: string,
  payload: unknown,
  options: { token?: string; threadId?: string; authorization?: string } = {}
): Promise<void> {
  const endpoint = notificationEndpoint(provider, requested, saved);
  if (!endpoint) {
    throw new Error('Invalid or unsaved notification endpoint');
  }
  if (provider === 'gotify') {
    endpoint.pathname = endpoint.pathname.replace(/\/$/, '') + '/message';
    endpoint.searchParams.set('token', options.token ?? '');
  } else if (provider === 'discord' && options.threadId) {
    endpoint.searchParams.set('thread_id', options.threadId);
  }
  await axios.post(endpoint.href, payload, {
    maxRedirects: 0,
    headers: options.authorization
      ? { Authorization: options.authorization }
      : undefined,
  });
}
