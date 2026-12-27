import assert from 'node:assert/strict';
import { it } from 'node:test';
import { selectCandidates } from './utils.mjs';

it('shortlists locally but reports only fresh GitHub content and similarity', async (t) => {
  const index = {
    issues: [1, 2, 2, 3, 4, 5, '6'].map((number) => ({ number, title: 'old' })),
    embeddings: Array.from({ length: 7 }, () => [1, 0]),
  };
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    const number = Number(url.split('/').pop());
    requests.push(number);
    if (number === 3) return new Response(null, { status: 404 });
    return Response.json({
      number,
      title: number === 2 ? 'current' : 'different',
      state: 'open',
      body: ' updated ',
    });
  });
  const extract = async (texts) => ({
    tolist: () =>
      texts.map((text) =>
        text.startsWith('current')
          ? [0.9, 0]
          : text.startsWith('new')
            ? [1, 0]
            : [0, 1]
      ),
  });
  const result = await selectCandidates(
    { number: 1, title: 'new' },
    index,
    3,
    extract
  );
  assert.deepEqual(requests, [2, 3, 4]);
  assert.deepEqual(result, [
    {
      number: 2,
      title: 'current',
      state: 'open',
      body_preview: 'updated',
      score: 0.9,
    },
  ]);
});
