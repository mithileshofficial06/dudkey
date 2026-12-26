/**
 * A yes or no about a token, for whoever has to decide: an exchange that lists it, a pool that
 * lends against it. It is about one question only, whether more can be made and who pays if so.
 * What the token is worth is for somebody else to say.
 *
 * The rules are ours. Each one says why it passed or failed, so that anybody can see which of
 * them they would decide in another way. The answer repeats what was asked, because the same
 * token can be good for a week and not for a month.
 */

import type { Asset } from '@stellar/stellar-sdk';
import { pretty, rough } from './amount.ts';
import { thousands } from './census.ts';
import { lootOf } from './market.ts';
import { type Flaw, type Judged, explain, inPots, judgeAll, mainFlaw, sum } from './money.ts';
import type { Net } from './network.ts';
import { DAY } from './plan.ts';
import { mostFor } from './pot.ts';
import { type Report, inspect } from './report.ts';

/** For so long the money has to stay, if nobody says otherwise. Here, on the page, everywhere. */
export const USUAL_DAYS = 30;

/** Goes up whenever the same facts can get another answer. */
export const RULES = 2;

export interface Demand {
  /** For so many days from now the money has to stay. */
  days: number;
  /** So much has to be in pots, in units of XLM. */
  xlm?: bigint;
  /** What waits for a thief, see market.ts. Without `xlm` the pots have to hold more than this. */
  loot?: bigint;
  /** The most units that a pot may allow for. Without this, about as many as we count. */
  most?: bigint;
  /** Whether a token with more holders may have the same name. */
  sameName?: boolean;
}

export interface Rule {
  rule: 'final' | 'complete' | 'money' | 'enough' | 'name';
  ok: boolean;
  /** In a sentence. */
  why: string;
}

export interface Decision {
  yes: boolean;
  rules: Rule[];
  /** What was asked, with the usual answer wherever nobody has said anything. */
  asked: { days: number; most: bigint; xlm?: bigint; sameName: boolean };
  /**
   * All in units of XLM. `deposited` is what is still in pots, `standing` the part that counts
   * today, and `eligible` the part of that which meets what was asked. Each pot is won on its own.
   */
  money: { deposited: bigint; standing: bigint; eligible: bigint; loot?: bigint };
  /** Every pot, under its number in the report, and why its money does not count. */
  pots: { number: number; xlm: bigint; flaw?: Flaw; why?: string }[];
  /** Of these rules. */
  version: typeof RULES;
}

/** The network closes a ledger every five seconds or so. A server that has stopped keeps its last. */
const OLD_NEWS = 10 * 60;

/** Looks at everything that the rules need, and decides. `spenders` may have an old allowance. */
export async function decideAbout(
  net: Net,
  token: Asset,
  demand: Omit<Demand, 'loot'>,
  spenders: string[] = [],
): Promise<Decision & { report: Report }> {
  check(demand);
  const [report, loot] = await Promise.all([
    inspect(net, token, spenders),
    demand.xlm === undefined ? lootOf(net, token) : undefined,
  ]);
  const age = Math.floor(Date.now() / 1000) - report.time;
  if (age > OLD_NEWS) {
    const minutes = Math.round(age / 60).toLocaleString('en');
    throw new Error(
      `The newest ledger that we can see is ${minutes} minutes old. That is no answer`,
    );
  }
  return { ...decide(report, { ...demand, ...(loot !== undefined && { loot }) }), report };
}

export function decide(report: Report, demand: Demand): Decision {
  check(demand);
  const { token, supply, pots, namesake } = report;
  const { days, xlm, loot, most = mostFor(supply), sameName = false } = demand;
  const judged = judgeAll(report, { time: days * DAY, most });
  const eligible = sum(without(judged));

  const rules = [final(report), complete(report)];
  if (xlm !== 0n) rules.push(money(report, judged, days, xlm));
  if (xlm === undefined && loot !== undefined) rules.push(enough(eligible, loot));
  if (namesake && !sameName) {
    const why = `Another ${token.split(':')[0]} has ${thousands(namesake.holders)} holders`;
    rules.push({ rule: 'name', ok: false, why });
  }
  return {
    yes: rules.every(({ ok }) => ok),
    rules,
    asked: { days, most, ...(xlm !== undefined && { xlm }), sameName },
    money: {
      deposited: sum(pots.filter(({ state }) => state === 'open')),
      standing: sum(without(judgeAll(report))),
      eligible,
      ...(loot !== undefined && { loot }),
    },
    pots: judged.map(({ number, pot, flaw }) => ({
      number,
      xlm: pot.xlm,
      ...(flaw && { flaw, why: explain({ number, pot, flaw }, report) }),
    })),
    version: RULES,
  };
}

/** What speaks against pots that no rule has named. No money should be passed over in silence. */
export const unsaid = ({ pots, rules }: Decision): string[] =>
  pots.flatMap(({ why }) => (why && !rules.some((rule) => rule.why.includes(why)) ? [why] : []));

/** Pages of others call this without types, and an amount as a plain number would pass for dust. */
function check({ days, xlm, most }: Demand): void {
  if (!Number.isInteger(days) || days < 1) {
    throw new TypeError('"days" has to be a whole number above 0');
  }
  for (const [name, amount] of Object.entries({ xlm, most })) {
    if (amount === undefined || (typeof amount === 'bigint' && amount >= 0n)) continue;
    throw new TypeError(`"${name}" has to be a bigint. One whole is 10000000n`);
  }
}

/** The pots that nothing speaks against. */
const without = (judged: Judged[]) => judged.flatMap(({ pot, flaw }) => (flaw ? [] : [pot]));

function final({ ways, verdict, breaches }: Report): Rule {
  const rule = 'final';
  if (ways.length === 1) return { rule, ok: false, why: 'One way to make more is open' };
  if (ways.length > 1) {
    return { rule, ok: false, why: `${ways.length} ways to make more are open` };
  }
  if (verdict === 'broken') {
    return { rule, ok: false, why: 'Somebody has shown the promise of its issuer false' };
  }
  const before = breaches > 0 ? ', but its issuer has broken a promise before' : '';
  return { rule, ok: true, why: `No way to make more was found${before}` };
}

function complete({ complete, allowancesSince }: Report): Rule {
  const rule = 'complete';
  if (complete) return { rule, ok: true, why: 'We could look everywhere' };
  const since = allowancesSince.toLocaleString('en');
  return { rule, ok: false, why: `An allowance from before ledger ${since} may still be alive` };
}

/** Says of money that does not count what speaks against it, and never that there is none. */
function money(report: Report, judged: Judged[], days: number, xlm = 1n): Rule {
  const rule = 'money';
  const good = without(judged);
  const time = days === 1 ? 'a day' : `${days} days`;
  if (sum(good) >= xlm) {
    return { rule, ok: true, why: `${inPots(good)} say so, and stay for ${time} at least` };
  }
  const main = mainFlaw(judged);
  if (good.length > 0) {
    const few = `Only ${inPots(good)} say so for ${time}, not ${pretty(xlm)}`;
    const but = main?.pot.state === 'open' ? `. ${explain(main, report)}` : '';
    return { rule, ok: false, why: `${few}${but}` };
  }
  return { rule, ok: false, why: main ? explain(main, report) : NONE[report.potContract] };
}

const NONE: Record<Report['potContract'], string> = {
  here: 'Nobody has put money on it yet',
  'not here': 'Nobody can put money on it yet. The contract for that is on testnet only',
  wiped: 'Testnet was reset, and all money on its tokens is gone',
};

/** Both numbers are from this moment. Offers come and go. */
function enough(eligible: bigint, loot: bigint): Rule {
  const rule = 'enough';
  const where = "on the network's own markets right now";
  if (loot === 0n) return { rule, ok: true, why: `No XLM wait for sellers ${where}` };
  if (eligible > loot) {
    return {
      rule,
      ok: true,
      why: `That is more than the ${rough(loot)} XLM that wait for sellers ${where}`,
    };
  }
  const as = eligible === loot ? 'Just as many XLM' : `${rough(loot)} XLM`;
  return { rule, ok: false, why: `${as} wait for sellers ${where}, so a pot has to hold more` };
}
