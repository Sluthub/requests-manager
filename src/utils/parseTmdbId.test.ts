import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseTmdbId } from './parseTmdbId';

describe('parseTmdbId', () => {
  it('returns a number for a single positive decimal ID', () => {
    assert.equal(parseTmdbId('42'), 42);
    assert.equal(parseTmdbId('007'), 7);
  });

  it('rejects repeated, missing, imprecise and non-decimal route values', () => {
    for (const value of [
      undefined,
      ['42'],
      '',
      '0',
      '-3',
      '3.2',
      '1e3',
      '42-extra',
      '1,2',
      '9007199254740992',
    ]) {
      assert.equal(parseTmdbId(value), undefined);
    }
  });
});
