import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import { Keypair } from '@stellar/stellar-sdk';
import { badge, badgeWords, money } from '../src/badge.ts';
import letters from '../src/letters.json' with { type: 'json' };
import type { Pot } from '../src/pot.ts';
import type { Report, Verdict } from '../src/report.ts';

const ISSUER = Keypair.random().publicKey();

const pot = (xlm: bigint, change: Partial<Pot> = {}): Pot => ({
  issuer: ISSUER,
  funder: ISSUER,
  refundTo: 'GHOME',
  most: 1000n,
  xlm,
  ends: Date.now() / 1000 + 1000,
  state: 'open',
  ...change,
});

const report = (verdict: Verdict, code = 'ROOM', change: Partial<Report> = {}): Report => ({
  token: `${code}:${ISSUER}`,
  network: 'testnet',
  verdict,
  supply: 1000n,
  trustlines: 1,
  pots: [],
  ledger: 4242,
  ways: [],
  complete: true,
  allowancesSince: 1,
  hasContract: true,
  young: true,
  approves: false,
  ...change,
});

suite('the badge', () => {
  test('says in two lines how things are', () => {
    const says = (one: Report) => badgeWords(one).join(' / ');
    const sealed = report('sealed', 'ROOM', { pots: [pot(1_000_000_000n)] });
    const offer = { way: 'offer', id: '1', amount: 1n, wants: 'XLM', price: '1' } as const;
    assert.equal(says(sealed), 'No more ROOM can be made / 100 XLM say so');
    assert.equal(says(report('locked')), 'No key to ROOM found / But no money says so');
    assert.equal(
      says(report('leaking', 'ROOM', { ways: [offer] })),
      'More ROOM can be made / Locked, with one way left open',
    );
    assert.equal(says(report('open')), 'More ROOM can be made / The issuer has a key');
    assert.match(says(report('broken')), /^ROOM broke its promise/);
  });

  test('counts the money of the issuer only, and only while it has to stay', () => {
    const pots = [
      pot(100n * 10_000_000n),
      pot(25n * 10_000_000n),
      pot(9_999n * 10_000_000n, { funder: 'GOTHER' }),
      pot(9_999n * 10_000_000n, { ends: 1 }),
      pot(9_999n * 10_000_000n, { state: 'refunded' }),
    ];
    assert.equal(money(pots, `ROOM:${ISSUER}`), '125');
  });

  test('is one picture that loads nothing and needs no font', () => {
    const svg = badge(report('open'));
    assert.match(svg, /^<svg [^>]*viewBox="0 0 \d+ 72"/);
    assert.match(svg, /<title>More ROOM can be made\. The issuer has a key\. Seen at ledger 4242/);
    assert.doesNotMatch(svg, /<text|<image|href|url\(|NaN|undefined/);
  });

  test('grows with the name of the token, and keeps its small letters', () => {
    const wide = (svg: string) => Number(/width="(\d+)"/.exec(svg)![1]);
    const [short, long] = ['Y', 'TWELVELETTER'].map((code) => wide(badge(report('open', code))));
    assert.ok(long! > short! + 100);
    assert.notEqual(badge(report('open', 'yXLM')), badge(report('open', 'YXLM')));
  });

  test('has a letter for everything it may have to write', () => {
    const verdicts: Verdict[] = ['sealed', 'locked', 'leaking', 'open', 'broken'];
    const words = verdicts.flatMap((verdict) => badgeWords(report(verdict))).join('');
    const code = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const missing = [...`${words.toUpperCase()}${code}.,`].filter(
      (sign) => sign !== ' ' && !(sign in letters),
    );
    assert.deepEqual(missing, []);
  });

  test('carries a date if it is saved as a picture', () => {
    assert.match(badge(report('open'), new Date('2026-12-25T12:00:00Z')), /25 Dec 2026/);
  });
});
