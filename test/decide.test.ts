import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import { decide } from '../src/decide.ts';
import { DAY } from '../src/plan.ts';
import type { Pot } from '../src/pot.ts';
import type { Report } from '../src/report.ts';

const NOW = 1_800_000_000;
const XLM = 10_000_000n;

const pot = (xlm: number, days: number, change: Partial<Pot> = {}): Pot => ({
  issuer: 'GISSUER',
  funder: 'GISSUER',
  refundTo: 'GHOME',
  most: 1000n,
  xlm: BigInt(xlm) * XLM,
  ends: NOW + days * DAY,
  state: 'open',
  ...change,
});

const report = (change: Partial<Report> = {}): Report => ({
  version: 1,
  token: 'ROOM:GISSUER',
  network: 'testnet',
  verdict: 'sealed',
  time: NOW,
  supply: 1000n,
  trustlines: 5,
  backing: { issuer: 0n, others: 0n },
  breaches: 0,
  pots: [pot(100, 90)],
  ledger: 4242,
  ways: [],
  complete: true,
  allowancesSince: 1_234_567,
  hasContract: true,
  young: true,
  approves: false,
  ...change,
});

suite('the answer for whoever has to decide', () => {
  /** What speaks against a token. Nothing, if the answer is yes. */
  const against = (change: Partial<Report>, demand: Partial<Parameters<typeof decide>[1]> = {}) => {
    const { yes, rules } = decide(report(change), { days: 30, ...demand });
    const no = rules.filter(({ ok }) => !ok);
    assert.equal(yes, no.length === 0);
    return no.map(({ rule, why }) => `${rule}: ${why}`);
  };

  test('is yes if nobody can make more, and enough money says so', () => {
    assert.deepEqual(against({}, { loot: 99n * XLM }), []);
    assert.deepEqual(against({}, { xlm: 100n * XLM }), []);
    assert.deepEqual(decide(report(), { days: 30, loot: 99n * XLM }).rules, [
      { rule: 'final', ok: true, why: 'No way to make more was found' },
      { rule: 'complete', ok: true, why: 'We could look everywhere' },
      { rule: 'money', ok: true, why: '100 XLM say so, and stay for 30 days at least' },
      {
        rule: 'enough',
        ok: true,
        why: 'That is more than the 99 XLM for which new ones would sell right now',
      },
    ]);
  });

  test('is no if somebody can make more, or has shown it', () => {
    const admin = { way: 'admin', who: 'GOTHER' } as const;
    assert.deepEqual(against({ ways: [admin] }), ['final: One way to make more is open']);
    assert.deepEqual(against({ ways: [admin, { way: 'reopen' }] }), [
      'final: 2 ways to make more are open',
    ]);
    assert.deepEqual(against({ verdict: 'broken' }), [
      'final: Somebody has shown the promise of its issuer false',
    ]);
  });

  test('is no if we could not look everywhere', () => {
    assert.deepEqual(against({ complete: false }), [
      'complete: An allowance from before ledger 1,234,567 may still be alive',
    ]);
  });

  test('is no without money that stays long enough', () => {
    const none = ['money: Nobody has put money on it yet'];
    const short = ['money: 100 XLM say so, but not all of it has to stay for 30 days'];
    const least = { xlm: 100n * XLM };
    assert.deepEqual(against({ pots: [] }), none);
    assert.deepEqual(against({ pots: [pot(100, 90, { state: 'broken' })] }), none);
    assert.deepEqual(against({ pots: [pot(100, 29)] }), short);
    assert.deepEqual(against({ pots: [pot(100, 29)] }, { days: 29 }), []);
    assert.deepEqual(against({ pots: [pot(60, 90), pot(40, 29)] }, least), short);
    assert.deepEqual(against({ pots: [pot(60, 90), pot(39, 30)] }, least), [
      'money: Only 99 XLM say so, not 100',
    ]);
    assert.deepEqual(against({ pots: [pot(60, 90), pot(40, 30)] }, least), []);
  });

  test('is no if a thief would rather sell than show it', () => {
    assert.deepEqual(against({}, { loot: 975_098_0500975n }), [
      'enough: New ones would sell for about 975,098 XLM right now, so a pot has to hold more',
    ]);
    assert.equal(against({}, { loot: 100n * XLM }).length, 1);
    assert.deepEqual(against({}, { loot: 0n }), []);
    // Whoever names a sum has thought about that.
    assert.deepEqual(against({}, { loot: 975_098n * XLM, xlm: 50n * XLM }), []);
  });

  test('leaves the money out for whoever does not ask for any', () => {
    assert.deepEqual(against({ pots: [] }, { xlm: 0n }), []);
    assert.equal(decide(report(), { days: 30, xlm: 0n }).rules.length, 2);
  });

  test('does not count a promise that allows for far more, or for less, than there are', () => {
    const none = ['money: Nobody has put money on it yet'];
    assert.deepEqual(against({ pots: [pot(100, 90, { most: 999n })] }), none);
    assert.deepEqual(against({ pots: [pot(100, 90, { most: 1011n })] }), none);
    assert.deepEqual(against({ pots: [pot(100, 90, { most: 1011n })] }, { most: 1011n }), []);
    // Anybody can burn some. That must not turn a yes into a no.
    assert.deepEqual(against({ supply: 995n }), []);
  });

  test('is no if a larger token has the name, unless that is known', () => {
    const namesake = { token: 'ROOM:GOTHER', holders: 1_021_333 };
    assert.deepEqual(against({ namesake }), ['name: Another ROOM has 1,021,333 holders']);
    assert.deepEqual(against({ namesake }, { sameName: true }), []);
  });
});
