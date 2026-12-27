import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import { ask } from '../scripts/websites.ts';
import { toUnits } from '../src/amount.ts';
import { type Said, type Told, isPassed, promiseInWords } from '../src/census.ts';
import { type Way, limitOf } from '../src/find.ts';

const site = 'room.example';
const issuer = 'GAX25ZVO4JVPEDK3R7EUFCGVI5XCOQGMVGQNZVFLGY2RWTBIQBW2ZNLT';
const token = `ROOM:${issuer}`;
const ROOM = { code: 'ROOM', issuer };
const readAt = '2026-12-20T00:00:00Z';
const ONE = toUnits('1');
const told = { token, site, kind: 'max' as const, most: '1000', readAt, confirmed: true };
const last: Told[] = [
  told,
  { ...told, token: `OTHER:${issuer}`, site: 'old.example', most: '5' },
  { ...told, token: `SOLD:${issuer}`, most: '7' },
];

/** What the count keeps if the website has these lines about its tokens. */
const says = (...lines: object[]) =>
  ask(site, [token], last, async () => ({ CURRENCIES: lines as never }));
const fails = (error: Error) => ask(site, [token], last, () => Promise.reject(error));

suite('what a website promises', () => {
  test('is a number that never changes, or one that is never passed', async () => {
    const words = 'We are new. There will only ever be ';
    const lines: [object, Said['kind'], string][] = [
      [{ fixed_number: 999.5 }, 'fixed', '999.5'],
      [{ max_number: '1,999.5' }, 'max', '1999.5'],
      [{ conditions: `${words}100 billion ROOM tokens in existence.` }, 'sentence', '100000000000'],
      [{ conditions: `${words}1,250.5 million tokens.` }, 'sentence', '1250500000'],
      // Whoever says two things is held to the larger one.
      [{ fixed_number: 10, max_number: 20 }, 'max', '20'],
    ];
    for (const [line, kind, most] of lines) {
      const { promises, named, outcome } = await says({ code: 'ROOM', issuer, ...line });
      assert.equal(outcome, 'has a file');
      assert.equal(named, 1);
      assert.equal(promises.length, 1);
      assert.partialDeepStrictEqual(promises[0], { token, site, kind, most, confirmed: true });
      assert.ok(Date.now() - Date.parse(promises[0]!.readAt) < 60_000);
    }
  });

  test('remembers what it was before', async () => {
    const twice = await ask(
      site,
      [token],
      (await says({ ...ROOM, max_number: 2000 })).promises,
      () => Promise.resolve({ CURRENCIES: [{ ...ROOM, fixed_number: 3000 }] as never }),
    );
    const [now] = twice.promises;
    assert.equal(now!.most, '3000');
    assert.deepEqual(
      now!.before!.map(({ most }) => most),
      ['1000', '2000'],
    );
    assert.equal(now!.before![0]!.readAt, readAt);
    const [same] = (await says({ ...ROOM, fixed_number: 1000 })).promises;
    assert.equal(same!.before, undefined);
  });

  test('is nothing if it means nothing', async () => {
    const lines = [
      ROOM,
      { ...ROOM, is_unlimited: true, max_number: 10 },
      { ...ROOM, fixed_number: 0 },
      { ...ROOM, fixed_number: 'a million' },
      { ...ROOM, fixed_number: 922_337_203_685 }, // There is no room for more.
      { ...ROOM, issuer: issuer.replace('GAX', 'GBX'), fixed_number: 10 }, // Of others.
      // The example in SEP-1, which many have left in their files.
      { ...ROOM, conditions: 'There will only ever be 10,000 GOAT tokens in existence.' },
    ];
    const outcome = 'has a file';
    assert.deepEqual(await says(...lines), { promises: [], named: 1, outcome });
    assert.deepEqual(await says(), { promises: [], named: 0, outcome });
  });

  test('ends with the file and with the website', async () => {
    const gone = [
      new Error('Request failed with status code 404'),
      new Error('Request failed with status code 410'),
      Object.assign(new Error('queryA ENOTFOUND room.example'), { code: 'ENOTFOUND' }),
    ];
    for (const error of gone) {
      assert.deepEqual(await fails(error), { promises: [], named: 0, outcome: 'has none' });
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
      const promises = [{ ...told, confirmed: false }];
      assert.deepEqual(await fails(error), { promises, named: 1, outcome });
    }
  });

  test('is passed when there is more, and not when it was rounded', () => {
    const passed = (most: string, supply: string) =>
      isPassed({ most: toUnits(most), supply: toUnits(supply) });
    assert.equal(passed('922337000000', '922337155628.2619332'), false);
    assert.equal(passed('1000000', '1010000'), false);
    assert.equal(passed('1000000', '1010000.0000001'), true);
  });

  test('is told with its kind and its day', () => {
    const promise = { site, kind: 'fixed' as const, most: ONE, readAt, confirmed: true };
    assert.equal(
      promiseInWords(promise, { supply: ONE, limit: undefined, ways: [] }),
      'Its website, room.example, promises: always 1 (read on 20 December 2026).',
    );
    assert.equal(
      promiseInWords(
        { ...promise, kind: 'max', confirmed: false },
        { supply: 2n * ONE, limit: undefined, ways: [] },
      ),
      'Its website, room.example, promised: never more than 1 (read on 20 December 2026, and it has not answered since). ' +
        'There are more already.',
    );
  });

  test('is not kept by fewer either, if it says "always"', () => {
    const says = (kind: 'fixed' | 'max', supply: string, more?: string) => {
      const promise = { site, kind, most: toUnits('1000'), readAt, confirmed: true };
      const ways: Way[] = more
        ? [{ way: 'offer', id: '1', amount: toUnits(more), wants: 'XLM', price: '1' }]
        : [];
      const [now, limit] = [toUnits(supply), limitOf(ways, toUnits(supply))];
      return promiseInWords(promise, { supply: now, limit, ways }).split('2026). ')[1];
    };
    assert.equal(says('fixed', '500'), 'There are only 500 now.');
    assert.equal(says('max', '500'), 'That holds, as far as we can see.');
    // Not even all that is on offer would make it true.
    assert.equal(says('fixed', '500', '100'), 'There are only 500 now.');
    assert.equal(says('fixed', '500', '600'), 'What is still open would go past that.');
    // People round, and some of it gets lost.
    assert.equal(says('fixed', '990'), 'That holds, as far as we can see.');
    assert.equal(says('fixed', '989.9'), 'There are only 989.9 now.');
  });

  test('is one thing, and whether more can be made is another', () => {
    const says = (supply: bigint, ...ways: Way[]) => {
      const promise = { site, kind: 'max' as const, most: 100n * ONE, readAt, confirmed: true };
      const words = promiseInWords(promise, { supply, limit: limitOf(ways, supply), ways });
      return words.replace(/^.* never more than 100 \(read on [^)]+\)\. ?/, '');
    };
    const offer = (whole: bigint): Way => ({
      way: 'offer',
      id: '1',
      amount: whole * ONE,
      wants: 'XLM',
      price: '1',
    });
    const allowance: Way = { way: 'allowance', spender: 'GTHIEF', amount: 30n * ONE, until: 1 };
    assert.equal(says(100n * ONE), 'That holds, as far as we can see.');
    // The rest of a sale that was planned.
    assert.equal(
      says(40n * ONE, offer(50n), offer(10n)),
      'All that is still open stays within that.',
    );
    assert.equal(says(40n * ONE, offer(50n), allowance), 'What is still open would go past that.');
    assert.equal(says(102n * ONE), 'There are more already.');
    const admin: Way = { way: 'admin', who: 'CMINTER' };
    assert.equal(says(40n * ONE, offer(1n), admin), 'But somebody can still make more than that.');
  });
});
