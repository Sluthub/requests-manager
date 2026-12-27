import axios from 'axios';
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { notificationEndpoint, postNotification } from './endpoint';

it('allows official test endpoints only for their own service', () => {
  const discord = 'https://discord.com/api/webhooks/123/example';
  const slack = 'https://hooks.slack.com/services/TEAM/APP/example';
  assert.equal(notificationEndpoint('discord', discord, '')?.href, discord);
  assert.equal(notificationEndpoint('slack', slack, '')?.href, slack);
  assert.equal(
    notificationEndpoint('ntfy', 'https://ntfy.sh', '')?.href,
    'https://ntfy.sh/'
  );
  assert.equal(notificationEndpoint('discord', slack, ''), undefined);
  assert.equal(
    notificationEndpoint('slack', 'https://hooks.slack.com/', ''),
    undefined
  );
  assert.equal(
    notificationEndpoint('discord', 'https://discord.com/', ''),
    undefined
  );
  assert.equal(
    notificationEndpoint('gotify', 'https://ntfy.sh', ''),
    undefined
  );
});

it('matches normalized saved destinations including path, port and query', () => {
  const saved = 'http://notify.local/service?channel=one';
  for (const service of ['discord', 'slack', 'ntfy', 'gotify'] as const) {
    assert.equal(
      notificationEndpoint(
        service,
        'http://NOTIFY.local:80/service?channel=one',
        saved
      )?.href,
      saved
    );
    for (const value of [
      'http://notify.local:8080/service?channel=one',
      'http://notify.local/other?channel=one',
      'http://notify.local/service?channel=two',
      'https://notify.local/service?channel=one',
    ]) {
      assert.equal(notificationEndpoint(service, value, saved), undefined);
    }
    for (const invalid of [
      '',
      'not a URL',
      'file:///local',
      'https://user@example.com/',
      'http://notify.local/#part',
    ]) {
      assert.equal(notificationEndpoint(service, invalid, invalid), undefined);
    }
  }
});

it('binds query parameters to saved URLs and never follows redirects', async (t) => {
  const post = t.mock.method(axios, 'post', async () => ({ status: 200 }));
  const gotify = 'http://gotify:8080/prefix/?lang=en';
  const discord = 'https://discord.com/api/webhooks/123/example?wait=true';
  const ntfy = 'http://ntfy:8123/';
  await postNotification('gotify', gotify, gotify, {}, { token: 'a+b&c' });
  await postNotification('discord', discord, '', {}, { threadId: '42' });
  await postNotification(
    'ntfy',
    ntfy,
    ntfy,
    {},
    { authorization: 'Bearer fixture' }
  );
  await postNotification(
    'slack',
    'https://hooks.slack.com/services/T/B/example',
    '',
    {}
  );

  assert.equal(post.mock.callCount(), 4);
  const calls = post.mock.calls.map((call) => call.arguments);
  assert.equal(
    calls[0][0],
    'http://gotify:8080/prefix/message?lang=en&token=a%2Bb%26c'
  );
  assert.equal(calls[1][0], discord + '&thread_id=42');
  assert.deepEqual(calls[2][2]?.headers, { Authorization: 'Bearer fixture' });
  for (const args of calls) {
    assert.equal(args[2]?.maxRedirects, 0);
  }
  await assert.rejects(
    postNotification(
      'ntfy',
      'http://other.example/',
      ntfy,
      {},
      { authorization: 'Bearer fixture' }
    ),
    { message: 'Invalid or unsaved notification endpoint' }
  );
  assert.equal(post.mock.callCount(), 4);
});
