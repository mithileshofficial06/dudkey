/** Lists of tokens as wallets share them, and what Dudkey adds to them. Asks no network. */

import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import { Keypair } from '@stellar/stellar-sdk';
import {
  type TokenList,
  addNotes,
  inspectAll,
  noteOf,
  onlyFinal,
  parseList,
  tokensOn,
} from '../src/lists.ts';
import type { Net } from '../src/network.ts';
import type { Report, Verdict } from '../src/report.ts';
import { parseToken } from '../src/token.ts';
import { SOMEBODY, about } from './pretend.ts';
import { faultsOf } from './schema.ts';

const issuer = () => Keypair.random().publicKey();
const [ONE, TWO, THREE] = [issuer(), issuer(), issuer()];
const list = (assets: TokenList['assets'], more: Partial<TokenList> = {}): TokenList => ({
  name: 'A list for tests',
  provider: 'Somebody',
  version: '1.0',
  network: 'public',
  assets,
  ...more,
});
const HUNDRED = [{ xlm: '100', days: 365 }];

suite('a list that a wallet uses', () => {
  test('is read as the standard has it, and nothing else is', () => {
    const given = list([{ code: 'ONE', issuer: ONE }]);
    assert.deepEqual(parseList(JSON.stringify(given)), given);
    for (const other of [
      '<html>',
      '[]',
      '{}',
      '{"assets":[]}',
      '{"assets":[null]}',
      '{"assets":{}}',
    ]) {
      assert.throws(() => parseList(other), /no list of tokens/, other);
    }
  });

  test('names some tokens that are contracts of their own, and some twice', () => {
    const tokens = tokensOn(
      list([
        { code: 'ONE', issuer: ONE },
        { code: 'ONE', issuer: ONE, name: 'The same once more' },
        { code: 'OWN', contract: parseToken(`OWN:${TWO}`).contractId('x') },
        { code: 'BAD', issuer: 'G...' },
        { code: 'TWO', issuer: TWO },
      ]),
    );
    assert.deepEqual(tokens, [`ONE:${ONE}`, `TWO:${TWO}`]);
  });
});

suite('the note about a token', () => {
  const day = /\. Dudkey, \d+ \w{3} \d{4}$/;

  test('says in one sentence whether more can be made, and when we looked', async () => {
    const notes: [RegExp, Report][] = [
      [
        /^More can be made: its issuer has a key\./,
        await about([], (room) => room.signers.set(SOMEBODY, 1)),
      ],
      [/^We found no way to make more\./, await about([])],
      [/^We found no way to make more, and 100 XLM say so\./, await about(HUNDRED)],
      [
        /^We found no way to make more so far\. An old allowance may be missing\./,
        await about([], (room) => (room.young = false)),
      ],
      [
        /^Its issuer is locked, but one way to make more is open\./,
        await about([], (room) => room.offers.set('1', '5')),
      ],
      [
        /^Its issuer is locked, but a contract can make more\./,
        await about([], (room) => (room.admin = parseToken(`OWN:${TWO}`).contractId('x'))),
      ],
    ];
    for (const [words, report] of notes) {
      const note = noteOf(report);
      assert.match(note, words);
      assert.match(note, day);
      assert.ok(note.length <= 150, `${note.length}: ${note}`);
    }
  });

  test('goes into the field that the standard has for it, behind what is there', () => {
    const before = list([
      { code: 'ONE', issuer: ONE, comment: 'Ours since 2020.' },
      { code: 'TWO', issuer: TWO },
      { code: 'TRE', issuer: THREE, comment: 'x'.repeat(145) },
      { code: 'NEW', issuer: ONE },
    ]);
    const notes = new Map(
      [`ONE:${ONE}`, `TWO:${TWO}`, `TRE:${THREE}`].map((one) => [one, 'A note.']),
    );
    const after = addNotes(before, notes);
    assert.deepEqual(
      after.assets.map(({ comment }) => comment),
      // No warning of theirs is cut short for ours. And without an answer there is no note.
      ['Ours since 2020. A note.', 'A note.', 'x'.repeat(145), undefined],
    );
    assert.deepEqual({ ...after, assets: [] }, { ...before, assets: [] });
    assert.equal(before.assets[1]!.comment, undefined, 'the list of somebody else was changed');
  });
});

suite('the list of those that are final', () => {
  const lists = [
    list([
      {
        code: 'ONE',
        issuer: ONE,
        name: 'One',
        org: 'A firm & sons',
        domain: 'one.example',
        icon: 'https://one.example/1.png',
        decimals: 7,
        contract: 'not a contract',
      },
      { code: 'TWO', issuer: TWO },
    ]),
    list([
      { code: 'ONE', issuer: ONE, name: 'Another name' },
      { code: 'TRE', issuer: THREE },
    ]),
  ];
  const at = (verdict: Verdict) => ({ verdict }) as Report;
  const reports = (one: Verdict, two: Verdict, three: Verdict) =>
    new Map([
      [`ONE:${ONE}`, at(one)],
      [`TWO:${TWO}`, at(two)],
      [`TRE:${THREE}`, at(three)],
    ]);
  const DAY = new Date('2026-12-27T10:00:00Z');

  test('has only tokens of which we found no way to make more', () => {
    const names = (...verdicts: [Verdict, Verdict, Verdict]) =>
      onlyFinal(lists, reports(...verdicts), 'x', DAY).assets.map(({ code }) => code);
    assert.deepEqual(names('locked', 'sealed', 'backed'), ['ONE', 'TWO', 'TRE']);
    assert.deepEqual(names('locked', 'open', 'leaking'), ['ONE']);
    assert.deepEqual(names('locked', 'unsure', 'broken'), ['ONE']);
  });

  test('has none that we could not look at, and is no list if it would be empty', () => {
    const some = new Map([[`TWO:${TWO}`, at('locked')]]);
    assert.deepEqual(
      onlyFinal(lists, some, 'x', DAY).assets.map(({ code }) => code),
      ['TWO'],
    );
    assert.throws(() => onlyFinal(lists, new Map(), 'x', DAY), /None/);
  });

  test('can be read by every wallet that keeps to the standard', () => {
    const made = onlyFinal(lists, reports('locked', 'locked', 'locked'), 'Public Global', DAY);
    assert.deepEqual(faultsOf(made), []);
    assert.equal(made.version, '2026.1227');
    const [one] = made.assets;
    assert.equal(one!.contract, parseToken(`ONE:${ONE}`).contractId('Public Global'));
    assert.equal(one!.icon, 'https://one.example/1.png');
    assert.equal(one!.org, 'one.example');
    // The check itself has to notice something.
    assert.notDeepEqual(faultsOf({ ...made, provider: 'x' }), []);
    assert.notDeepEqual(faultsOf({ ...made, assets: [{ code: 'ONE' }] }), []);
  });
});

suite('looking at many tokens', () => {
  const tokens = Array.from({ length: 12 }, (_, at) => `T${at}:${issuer()}`);

  test('asks once more if there is no answer, and says of which there is none', async () => {
    const asked: string[] = [];
    let atOnce = 0;
    let most = 0;
    const look = async (_: Net, token: { getCode(): string }) => {
      const code = token.getCode();
      const times = asked.filter((one) => one === code).length;
      asked.push(code);
      most = Math.max(most, ++atOnce);
      await new Promise((done) => setTimeout(done, 1));
      atOnce--;
      if (code === 'T3' && times === 0) throw new Error('A bad minute');
      if (code === 'T5') throw new Error('Nobody answers');
      return { token: code, verdict: 'locked' } as Report;
    };
    const { reports, failed } = await inspectAll({} as Net, tokens, look);
    assert.equal(reports.size, 11);
    assert.deepEqual(
      [...reports.keys()],
      tokens.filter((one) => !one.startsWith('T5:')),
    );
    assert.deepEqual([...failed], [[tokens[5], 'Nobody answers']]);
    assert.equal(asked.filter((one) => one === 'T5').length, 2);
    assert.ok(most <= 3, `${most} at once`);
  });
});
