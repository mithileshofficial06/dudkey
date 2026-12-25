import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import { ask } from '../scripts/websites.ts';

const site = 'room.example';
const issuer = 'GAX25ZVO4JVPEDK3R7EUFCGVI5XCOQGMVGQNZVFLGY2RWTBIQBW2ZNLT';
const token = `ROOM:${issuer}`;
const last = [
  { token, site, most: '1000', readAt: '2026-12-20T00:00:00Z' },
  { token, site: 'old.example', most: '5', readAt: '2026-12-20T00:00:00Z' },
  { token: `SOLD:${issuer}`, site, most: '7', readAt: '2026-12-20T00:00:00Z' },
];

/** What the count keeps if the website has these lines about its tokens. */
const says = (...lines: object[]) =>
  ask(site, [token], last, async () => ({ CURRENCIES: lines as never }));
const fails = (error: Error) => ask(site, [token], last, () => Promise.reject(error));

suite('what a website promises', () => {
  test('is the most that there will ever be', async () => {
    for (const line of [{ fixed_number: 999.5 }, { max_number: 999.5 }]) {
      const { promises, outcome } = await says({ code: 'ROOM', issuer, ...line });
      assert.equal(outcome, 'has a file');
      assert.equal(promises.length, 1);
      assert.partialDeepStrictEqual(promises[0], { token, site, most: '999.5' });
      assert.ok(Date.now() - Date.parse(promises[0]!.readAt) < 60_000);
    }
  });

  test('is nothing if it means nothing', async () => {
    const lines = [
      { code: 'ROOM', issuer },
      { code: 'ROOM', issuer, is_unlimited: true },
      { code: 'ROOM', issuer, fixed_number: 0 },
      { code: 'ROOM', issuer, fixed_number: 'a million' },
      { code: 'ROOM', issuer, fixed_number: 922_337_203_685 }, // There is no room for more.
      { code: 'ROOM', issuer: issuer.replace('GAX', 'GBX'), fixed_number: 10 }, // Of others.
    ];
    assert.deepEqual(await says(...lines), { promises: [], outcome: 'has a file' });
    assert.deepEqual(await says(), { promises: [], outcome: 'has a file' });
  });

  test('ends with the file and with the website', async () => {
    const gone = [
      new Error('Request failed with status code 404'),
      new Error('Request failed with status code 410'),
      Object.assign(new Error('queryA ENOTFOUND room.example'), { code: 'ENOTFOUND' }),
    ];
    for (const error of gone) {
      assert.deepEqual(await fails(error), { promises: [], outcome: 'has none' });
    }
  });

  test('stays, with its day, while the website does not answer', async () => {
    const cause = Object.assign(new Error('refused'), { code: 'ECONNREFUSED' });
    const silent: [Error, string][] = [
      [new Error('Request failed with status code 403'), 'Request failed with status code 403'],
      [new Error('timeout of 15000ms exceeded'), 'timeout of 15000ms exceeded'],
      [new Error('fetch failed', { cause }), 'ECONNREFUSED'],
      [new Error('stellar.toml is invalid - line 1: what?'), 'stellar.toml is invalid'],
    ];
    for (const [error, outcome] of silent) {
      assert.deepEqual(await fails(error), { promises: [last[0]], outcome });
    }
  });
});
