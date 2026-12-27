import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import { called } from '../src/census.ts';
import { decide, decideAbout } from '../src/decide.ts';
import type { Way } from '../src/find.ts';
import { DAY } from '../src/plan.ts';
import type { Pot } from '../src/pot.ts';
import type { Report } from '../src/report.ts';
import { Pretend } from './pretend.ts';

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
  potContract: 'here',
  ledger: 4242,
  ways: [],
  complete: true,
  allowancesSince: 1_234_567,
  hasContract: true,
  young: true,
  approves: false,
  ...change,
});

suite('a decision', () => {
  test('is not made on old news', async () => {
    const room = new Pretend();
    room.signers.set(room.issuer, 0);
    const ask = () => room.run(() => decideAbout(room.net, room.token, { days: 30, xlm: 0n }));
    assert.equal((await ask()).yes, true);
    // A server that has stopped still answers, with the last ledger that it has seen.
    room.time -= 11 * 60;
    await assert.rejects(ask, /newest ledger that we can see is 11 minutes old/);
  });

  /** A locked token with 100 XLM on a promise of 1,000 units. */
  const promised = () => {
    const room = new Pretend();
    room.signers.set(room.issuer, 0);
    room.pots.push({
      funder: room.issuer,
      refund_to: room.issuer,
      most: 1000n * XLM,
      xlm: 100n * XLM,
      ends: BigInt(room.time + 90 * DAY),
    });
    return room;
  };
  const LATE: [string, RegExp, (room: Pretend, late: boolean) => void, string][] = [
    [
      'a count from before more were made',
      /\/assets/,
      (room, late) => (room.supply = late ? '1000' : '1100'),
      'money: Pot 0 has 100 XLM, but it allows for 1,000 ROOM, and there are 1,100 already',
    ],
    [
      'a market from before somebody came to buy',
      /buying=ROOM[^&]*&limit=200$/,
      (room, late) => (room.bids = late ? [] : ['200']),
      "enough: Whoever made more could sell it for up to 200 XLM on the network's own markets right now, so a pot has to hold more",
    ],
    [
      'the second page of such a market',
      /buying=ROOM.*cursor=200/,
      (room, late) => (room.bids = Array(late ? 200 : 201).fill('0.5')),
      "enough: Whoever made more could sell it for up to 100 XLM on the network's own markets right now, so a pot has to hold more",
    ],
    [
      'a pool from before somebody has filled it',
      /liquidity_pools/,
      (room, late) => (room.pool = late ? undefined : '150'),
      "enough: Whoever made more could sell it for up to 150 XLM on the network's own markets right now, so a pot has to hold more",
    ],
  ];
  for (const [what, asked, set, why] of LATE) {
    test(`does not go by ${what}`, async () => {
      const room = promised();
      const ask = () => room.run(() => decideAbout(room.net, room.token, { days: 30 }));
      assert.equal((await ask()).yes, true);
      set(room, false);
      let served = false;
      room.late = {
        asked,
        before: () => {
          served = true;
          set(room, true);
        },
        after: () => set(room, false),
      };
      const { yes, rules } = await ask();
      assert.ok(served, 'nobody got the old answer');
      assert.equal(yes, false);
      const said = rules.filter(({ ok }) => !ok).map(({ rule, why }) => `${rule}: ${why}`);
      assert.ok(said.includes(why), said.join('\n'));
    });
  }

  test('is neither yes nor no if nobody says what waits for sellers', async () => {
    const room = new Pretend();
    room.signers.set(room.issuer, 0);
    room.silent = /liquidity_pools/;
    const ask = (demand: { xlm?: bigint }) =>
      room.run(() => decideAbout(room.net, room.token, { days: 30, ...demand }));
    await assert.rejects(ask({}), /Horizon said 400/);
    // Whoever names a sum does not need the market.
    assert.equal((await ask({ xlm: 0n })).yes, true);
  });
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
      { rule: 'complete', ok: true, why: 'We looked everywhere' },
      { rule: 'money', ok: true, why: '100 XLM say so, and stay for 30 days at least' },
      {
        rule: 'enough',
        ok: true,
        why: "That is more than new ones would sell for on the network's own markets right now, which is 99 XLM",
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
    const least = { xlm: 100n * XLM };
    assert.deepEqual(against({ pots: [] }), ['money: Nobody has put money on it yet']);
    assert.deepEqual(against({ pots: [pot(100, 90, { state: 'broken' })] }), [
      'money: Somebody has won the 100 XLM of pot 0 with a proof',
    ]);
    assert.deepEqual(against({ pots: [pot(100, 29)] }), [
      'money: Pot 0 has 100 XLM, but only until 13 February 2027',
    ]);
    assert.deepEqual(against({ pots: [pot(100, 29)] }, { days: 29 }), []);
    assert.deepEqual(against({ pots: [pot(60, 90), pot(40, 29)] }, least), [
      'money: Only 60 XLM say so for 30 days, not 100. Pot 1 has 40 XLM, but only until 13 February 2027',
    ]);
    assert.deepEqual(against({ pots: [pot(60, 90), pot(39, 30)] }, least), [
      'money: Only 99 XLM in 2 pots say so for 30 days, not 100',
    ]);
    assert.deepEqual(against({ pots: [pot(60, 90), pot(40, 30)] }, least), []);
  });

  test('is no if a thief would rather sell than show it', () => {
    assert.deepEqual(against({}, { loot: 975_098_0500975n }), [
      "enough: Whoever made more could sell it for up to 975,098 XLM on the network's own markets right now, so a pot has to hold more",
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
    const but = 'money: Pot 0 has 100 XLM, but it allows for';
    assert.deepEqual(against({ pots: [pot(100, 90, { most: 999n })] }), [
      `${but} 0.0000999 ROOM, and there are 0.0001 already`,
    ]);
    assert.deepEqual(against({ pots: [pot(100, 90, { most: 1011n })] }), [
      `${but} up to 0.0001011 ROOM, and there are 0.0001`,
    ]);
    assert.deepEqual(against({ pots: [pot(100, 90, { most: 1011n })] }, { most: 1011n }), []);
    // Anybody can burn some. That must not turn a yes into a no.
    assert.deepEqual(against({ supply: 995n }), []);
  });

  test('is yes to the rest of a sale, for whoever has allowed for so many', () => {
    const offer: Way = { way: 'offer', id: '1', amount: 500n, wants: 'XLM', price: '1' };
    const selling = { verdict: 'leaking' as const, ways: [offer], limit: 1500n, pots: [] };
    const all = 'With all of that there would be 0.00015';
    assert.deepEqual(against(selling, { xlm: 0n }), [
      `final: One way to make more is open. ${all}`,
    ]);
    assert.deepEqual(against(selling, { xlm: 0n, most: 1499n }), [
      `final: One way to make more is open. ${all}`,
    ]);
    assert.deepEqual(against(selling, { xlm: 0n, most: 1500n }), []);
    // Whoever has an allowance could take any pot with it, however little it is.
    const allowance: Way = { way: 'allowance', spender: 'GTHIEF', amount: 500n, until: 9 };
    const lent = { ...selling, ways: [allowance] };
    assert.equal(against(lent, { xlm: 0n, most: 1500n }).length, 1);
    // Without a limit there is nothing to allow for.
    const endless = { ...selling, ways: [offer], limit: undefined };
    assert.deepEqual(against(endless, { xlm: 0n, most: 10n ** 18n }), [
      'final: One way to make more is open',
    ]);
    // A promise that somebody has shown false stays that, however little is left to sell.
    assert.deepEqual(against({ ...selling, verdict: 'broken' }, { xlm: 0n, most: 1500n }), [
      'final: Somebody has shown the promise of its issuer false',
    ]);
  });

  test('is no if there are more already than somebody has allowed for', () => {
    const few = 'final: There are 0.0001 already, more than the 0.0000999 allowed for';
    // Without a pot to look at, nothing else would say so.
    assert.deepEqual(against({}, { xlm: 0n, most: 999n }), [few]);
    assert.equal(against({}, { most: 999n })[0], few);
    assert.deepEqual(against({}, { xlm: 0n, most: 1000n }), []);
    assert.deepEqual(against({}, { xlm: 0n, most: 1100n }), []);
  });

  test('is no if there are more already than the website of the team has promised', () => {
    const promised = {
      site: 'room.example',
      kind: 'max' as const,
      most: 900n,
      readAt: '2026-12-25T00:00:00Z',
      confirmed: true,
    };
    assert.deepEqual(against({ promised }), [
      'promise: Its website promised 0.00009 at most, and there are 0.0001',
    ]);
    // Websites round their numbers.
    assert.deepEqual(against({ promised: { ...promised, most: 995n } }), []);
  });

  test('is no on mainnet if nobody could check whose name it is', () => {
    const counted = '2026-12-25T00:00:00Z';
    assert.deepEqual(against({ network: 'mainnet', counted }), []);
    assert.deepEqual(against({ network: 'mainnet' }), [
      'name: Our list of known names did not arrive, so this may be a copy of a larger token',
    ]);
    assert.deepEqual(against({ network: 'mainnet' }, { sameName: true }), []);
  });

  test('is an error for a question that makes no sense, and never a yes', () => {
    // Pages of others have no types that would tell them.
    for (const days of [0, -1, 1.5, Number.NaN, '30']) {
      assert.throws(() => decide(report(), { days: days as number }), /"days" has to be/);
    }
    for (const wrong of [100, '100', -1n]) {
      const demand = { days: 30, xlm: wrong as bigint };
      assert.throws(() => decide(report(), demand), /"xlm" has to be a bigint/);
      assert.throws(() => decide(report(), { days: 30, most: wrong as bigint }), /"most" has to/);
    }
  });

  test('is no if a larger token has the name, unless that is known', () => {
    const namesake = { token: 'ROOM:GOTHER', holders: 1_021_333 };
    assert.deepEqual(against({ namesake }), ['name: This is not the ROOM with 1,021,333 holders']);
    assert.deepEqual(against({ namesake }, { sameName: true }), []);
    // The money of the network has no issuer, so it is on no list of tokens.
    for (const token of ['XLM:GISSUER', 'xIm:GISSUER']) {
      assert.deepEqual(against({ token }), ['name: This is not the XLM of the network itself']);
    }
    assert.deepEqual(against({ token: 'yXLM:GISSUER' }), []);
    // Next to an amount the name alone would lie.
    assert.deepEqual(['XLM', 'XLM:GISSUER', 'yXLM:GISSUER'].map(called), [
      'XLM',
      'fake XLM',
      'yXLM',
    ]);
  });
});
