/**
 * Money behind a token, and what the badge, the decision, a seller and a buyer make of it. All of
 * them are asked about the same ledger here, because they once gave different answers.
 */

import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import { fromUnits, toUnits } from '../src/amount.ts';
import { badgeWords } from '../src/badge.ts';
import { type Demand, USUAL_DAYS, decide } from '../src/decide.ts';
import { type Flaw, explain, flawOf, judgeAll, mainFlaw } from '../src/money.ts';
import { DAY } from '../src/plan.ts';
import { mostFor } from '../src/pot.ts';
import { type Report, inspect } from '../src/report.ts';
import { potFor } from '../src/warranty.ts';
import { Pretend } from './pretend.ts';

const SOMEBODY = 'GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H';

interface Money {
  xlm: string;
  most?: string;
  days?: number;
  state?: 'Broken' | 'Refunded';
  funder?: string;
}

/** What we find out about 1,000 ROOM with this money on it. Its issuer is locked. */
async function about(pots: Money[], change: (room: Pretend) => void = () => {}): Promise<Report> {
  const room = new Pretend();
  room.signers.set(room.issuer, 0);
  for (const { xlm, most = '1000', days = 90, state, funder = room.issuer } of pots) {
    const breach = { by: SOMEBODY, how: ['Issuer'], at: BigInt(room.time - DAY) };
    room.pots.push({
      funder,
      refund_to: SOMEBODY,
      most: toUnits(most),
      xlm: toUnits(xlm),
      ends: BigInt(room.time + days * DAY),
      ...(state && { state: state === 'Broken' ? ['Broken', breach] : [state] }),
    });
  }
  change(room);
  return room.run(() => inspect(room.net, room.token));
}

const badgeOf = (report: Report) => badgeWords(report)[1];
/** What somebody hears who lists the token for the usual time. `loot` is in XLM. */
const answer = (
  report: Report,
  { loot = '0', ...demand }: { loot?: string } & Omit<Partial<Demand>, 'loot'> = {},
) => {
  const all = { days: USUAL_DAYS, loot: toUnits(loot), ...demand };
  const { yes, rules, asked, pots } = decide(report, all);
  const why = (name: string) => rules.find(({ rule }) => rule === name)?.why ?? '';
  return { yes, says: why('money'), enough: why('enough'), asked, pots };
};
const month = { time: USUAL_DAYS * DAY };
/** The pot that a seller relies on. */
const sold = ({ pots, supply, time }: Report, need: { time: number; most?: bigint } = month) =>
  potFor(pots, supply, time, need.time, need.most);

suite('money that is there is never "nobody"', () => {
  test('99 XLM on fewer tokens than there are', async () => {
    const report = await about([{ xlm: '99', most: '990' }]);
    assert.equal(report.verdict, 'locked');
    assert.equal(badgeOf(report), '99 XLM on it do not count. There are more than promised');
    const { yes, says, pots } = answer(report);
    assert.equal(yes, false);
    assert.equal(says, 'Pot 0 has 99 XLM, but it allows for 990 ROOM, and there are 1,000 already');
    assert.equal(pots[0]!.flaw, 'below');
    assert.equal(sold(report), undefined);
  });

  test('99 XLM on far more tokens than there are', async () => {
    const report = await about([{ xlm: '99', most: '2000' }]);
    // No key is left, and whoever has one gets the money. So the badge is right.
    assert.equal(badgeOf(report), 'Its issuer pays 99 XLM to whoever has one');
    const why = 'Pot 0 has 99 XLM, but it allows for up to 2,000 ROOM, and there are 1,000';
    assert.equal(answer(report).yes, false);
    assert.equal(answer(report).says, why);
    // A seller cannot pick what a buyer will refuse, unless both say that they want it.
    assert.equal(sold(report), undefined);
    const most = toUnits('2000');
    assert.equal(sold(report, { ...month, most }), 0);
    assert.equal(answer(report, { most }).yes, true);
  });

  test('1 XLM on the right promise next to 99 on a wide one, in any order', async () => {
    const [wide, right] = [{ xlm: '99', most: '2000' }, { xlm: '1' }];
    for (const [order, good] of [
      [[wide, right], 1],
      [[right, wide], 0],
    ] as const) {
      const report = await about([...order]);
      assert.equal(badgeOf(report), 'Its issuer pays 100 XLM in 2 pots to whoever has one');
      assert.equal(sold(report), good);
      const { yes, says, pots } = answer(report);
      assert.equal(yes, true);
      assert.equal(says, '1 XLM say so, and stay for 30 days at least');
      assert.equal(pots[good]!.flaw, undefined);
      assert.equal(pots[1 - good]!.flaw, 'above');
      assert.equal(
        answer(report, { xlm: toUnits('50') }).says,
        `Only 1 XLM say so for 30 days, not 50. Pot ${1 - good} has 99 XLM, but it allows for up to 2,000 ROOM, and there are 1,000`,
      );
    }
  });

  test('10 XLM that stay for 14 days only', async () => {
    const report = await about([{ xlm: '10', days: 14 }]);
    assert.equal(badgeOf(report), 'Its issuer pays 10 XLM to whoever has one');
    assert.equal(answer(report, { days: 7 }).yes, true);
    assert.equal(answer(report, { days: 14 }).yes, true);
    const { yes, says, asked } = answer(report);
    assert.equal(yes, false);
    assert.match(says, /^Pot 0 has 10 XLM, but only until \d+ \w+ \d{4}$/);
    // Both answers say what was asked, so nobody takes one for the other.
    assert.equal(asked.days, 30);
    assert.equal(answer(report, { days: 7 }).asked.days, 7);
    assert.equal(sold(report), undefined);
    assert.equal(sold(report, { time: 14 * DAY }), 0);
  });

  test('less than an XLM that waits for sellers is not shown as none', async () => {
    const report = await about([{ xlm: '1' }]);
    const { yes, enough } = answer(report, { loot: '0.3' });
    assert.equal(yes, true);
    assert.match(enough, /^That is more than the 0\.3 XLM that wait for sellers/);
  });

  test('a pot has to hold more than waits for sellers, by one unit at least', async () => {
    const report = await about([{ xlm: '1' }]);
    assert.equal(answer(report, { loot: '0.9999999' }).yes, true);
    const equal = answer(report, { loot: '1' });
    assert.equal(equal.yes, false);
    assert.match(equal.enough, /^Just as many XLM wait .* so a pot has to hold more$/);
    const less = answer(report, { loot: '1.0000001' });
    assert.equal(less.yes, false);
    assert.match(less.enough, /^1\.0000001 XLM wait for sellers/);
    assert.match(answer(report).enough, /^No XLM wait for sellers/);
  });

  test('two pots are two prizes, and a warranty relies on one of them', async () => {
    const report = await about([{ xlm: '3' }, { xlm: '5' }]);
    assert.equal(badgeOf(report), 'Its issuer pays 8 XLM in 2 pots to whoever has one');
    assert.equal(answer(report).says, '8 XLM in 2 pots say so, and stay for 30 days at least');
    assert.equal(sold(report), 1);
    // The older one, if both hold as much.
    assert.equal(sold(await about([{ xlm: '5' }, { xlm: '5' }])), 0);
  });

  test('a network without pots, and one that has forgotten them', async () => {
    const none = await about([], (room) => void delete room.network.pot);
    assert.equal(none.potContract, 'not here');
    assert.equal(badgeOf(none), 'No money on it. Pots are on testnet only');
    assert.match(answer(none).says, /^Nobody can put money on it yet\./);
    assert.equal(answer(none).yes, false);
    // Whoever asks for no money gets an answer all the same.
    assert.equal(answer(none, { xlm: 0n }).yes, true);

    const wiped = await about([], (room) => void (room.wiped = true));
    assert.equal(wiped.potContract, 'wiped');
    assert.equal(badgeOf(wiped), 'No money on it since testnet was reset');
    assert.match(answer(wiped).says, /^Testnet was reset/);

    const empty = await about([]);
    assert.equal(empty.potContract, 'here');
    assert.equal(badgeOf(empty), 'Nobody has put money on it');
    assert.equal(answer(empty).says, 'Nobody has put money on it yet');
  });

  test('money that was won, that went back, and that can leave at any moment', async () => {
    const won = await about([{ xlm: '4', funder: SOMEBODY, state: 'Broken' }]);
    assert.equal(badgeOf(won), 'Somebody won 4 XLM with a proof before');
    assert.equal(answer(won).says, 'Somebody has won the 4 XLM of pot 0 with a proof');
    const back = await about([{ xlm: '4', state: 'Refunded' }]);
    assert.equal(badgeOf(back), '4 XLM on it went back');
    const over = await about([{ xlm: '4', days: 0 }]);
    assert.equal(badgeOf(over), '4 XLM on it can leave at any time');
    assert.match(answer(over).says, /^Pot 0 has 4 XLM, but since .* it can leave at any time$/);
  });
});

test('all that is there, what counts today, and what meets the need are three sums', async () => {
  const report = await about([
    { xlm: '1' },
    { xlm: '10', days: 14 },
    { xlm: '100', most: '2000' },
    { xlm: '1000', most: '990' },
    { xlm: '10000', days: 0 },
    { xlm: '100000', state: 'Refunded' },
  ]);
  const { money, version, asked } = decide(report, { days: 30, loot: 5n });
  assert.deepEqual(money, {
    deposited: toUnits('11111'),
    standing: toUnits('111'),
    eligible: toUnits('1'),
    loot: 5n,
  });
  assert.deepEqual(asked, { days: 30, most: toUnits('1010'), sameName: false });
  assert.equal(version, 2);
  assert.equal(mainFlaw(judgeAll(report, month))?.number, 2);
});

test('a promise broken before stays in sight behind a new one', async () => {
  const report = await about([{ xlm: '100', state: 'Broken' }, { xlm: '7' }]);
  assert.equal(report.verdict, 'sealed');
  assert.equal(
    badgeOf(report),
    'Its issuer pays 7 XLM to whoever has one, after one broken promise',
  );
  const [first] = decide(report, { days: 30 }).rules;
  assert.match(first!.why, /but its issuer has broken a promise before$/);
});

test('each flaw has its sentence', () => {
  const report = { token: 'ROOM:G', supply: toUnits('1000') };
  const now = 1_800_000_000;
  const need = { time: 30 * DAY };
  const pot = {
    issuer: 'G',
    funder: 'G',
    refundTo: 'G',
    most: toUnits('1010'),
    xlm: toUnits('12.5'),
    ends: now + 30 * DAY,
    state: 'open' as const,
  };
  const flaw = (change: object) => flawOf({ ...pot, ...change }, report.supply, now, need);
  assert.equal(flaw({}), undefined);
  assert.equal(flaw({ most: report.supply }), undefined);
  assert.equal(flaw({ most: mostFor(report.supply) + 1n }), 'above');
  assert.equal(flaw({ most: report.supply - 1n }), 'below');
  assert.equal(flaw({ ends: pot.ends - 1 }), 'short');
  assert.equal(flaw({ ends: now }), 'over');
  assert.equal(flaw({ state: 'broken' }), 'taken');
  assert.equal(flaw({ state: 'refunded' }), 'back');
  const flaws: Flaw[] = ['above', 'short', 'below', 'over', 'taken', 'back'];
  for (const flaw of flaws) {
    const words = explain({ number: 3, pot, flaw }, report);
    assert.match(words, /pot 3/i, flaw);
    assert.match(words, new RegExp(`${fromUnits(pot.xlm).replace('.', '\\.')} XLM`), flaw);
  }
});
