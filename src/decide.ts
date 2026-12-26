/**
 * A yes or no about a token, for whoever has to decide: an exchange that lists it, a pool that
 * lends against it. It is about one question only, whether more can be made and who pays if so.
 * What the token is worth is for somebody else to say.
 *
 * The rules are ours. Each one says why it passed or failed, so that anybody can see which of
 * them they would decide in another way.
 */

import type { Asset } from '@stellar/stellar-sdk';
import { pretty, whole } from './amount.ts';
import { thousands } from './census.ts';
import { lootOf } from './market.ts';
import type { Net } from './network.ts';
import { DAY } from './plan.ts';
import { type Pot, mostFor, vouches } from './pot.ts';
import { type Report, inspect } from './report.ts';

export interface Demand {
  /** For so many days from now the money has to stay. */
  days: number;
  /** So much has to be in pots, in units of XLM. */
  xlm?: bigint;
  /** What a thief could get, see market.ts. Without `xlm` the pots have to hold more than this. */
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
}

/** Looks at everything that the rules need, and decides. `spenders` may have an old allowance. */
export async function decideAbout(
  net: Net,
  token: Asset,
  demand: Omit<Demand, 'loot'>,
  spenders: string[] = [],
): Promise<Decision & { loot?: bigint; report: Report }> {
  const [report, loot] = await Promise.all([
    inspect(net, token, spenders),
    demand.xlm === undefined ? lootOf(net, token) : undefined,
  ]);
  const seen = loot === undefined ? {} : { loot };
  return { ...decide(report, { ...demand, ...seen }), ...seen, report };
}

export function decide(report: Report, demand: Demand): Decision {
  const { token, supply, time, pots, namesake } = report;
  const { days, xlm, loot, most = mostFor(supply), sameName = false } = demand;
  const good = pots.filter((pot) => vouches(pot, supply, time) && pot.most <= most);
  const today = sum(good);
  const later = sum(good.filter(({ ends }) => ends >= time + days * DAY));

  const rules = [final(report), complete(report)];
  if (xlm !== 0n) rules.push(money(today, later, days, xlm));
  if (xlm === undefined && loot !== undefined) rules.push(enough(later, loot));
  if (namesake && !sameName) {
    const why = `Another ${token.split(':')[0]} has ${thousands(namesake.holders)} holders`;
    rules.push({ rule: 'name', ok: false, why });
  }
  return { yes: rules.every(({ ok }) => ok), rules };
}

const sum = (pots: Pot[]) => pots.reduce((all, { xlm }) => all + xlm, 0n);

function final({ ways, verdict }: Report): Rule {
  const rule = 'final';
  if (ways.length === 1) return { rule, ok: false, why: 'One way to make more is open' };
  if (ways.length > 1) {
    return { rule, ok: false, why: `${ways.length} ways to make more are open` };
  }
  if (verdict === 'broken') {
    return { rule, ok: false, why: 'Somebody has shown the promise of its issuer false' };
  }
  return { rule, ok: true, why: 'No way to make more was found' };
}

function complete({ complete, allowancesSince }: Report): Rule {
  const rule = 'complete';
  if (complete) return { rule, ok: true, why: 'We could look everywhere' };
  const since = allowancesSince.toLocaleString('en');
  return { rule, ok: false, why: `An allowance from before ledger ${since} may still be alive` };
}

/** `today` is in the pots now, and `later` still when the time is over. */
function money(today: bigint, later: bigint, days: number, xlm = 1n): Rule {
  const rule = 'money';
  const time = days === 1 ? 'a day' : `${days} days`;
  if (later >= xlm) {
    return { rule, ok: true, why: `${pretty(later)} XLM say so, and stay for ${time} at least` };
  }
  if (today === 0n) return { rule, ok: false, why: 'Nobody has put money on it yet' };
  if (today >= xlm) {
    const why = `${pretty(today)} XLM say so, but not all of it has to stay for ${time}`;
    return { rule, ok: false, why };
  }
  return { rule, ok: false, why: `Only ${pretty(today)} XLM say so, not ${pretty(xlm)}` };
}

function enough(later: bigint, loot: bigint): Rule {
  const rule = 'enough';
  if (loot === 0n) return { rule, ok: true, why: 'Nobody offers XLM for new ones right now' };
  if (later > loot) {
    const why = `That is more than the ${whole(loot)} XLM for which new ones would sell right now`;
    return { rule, ok: true, why };
  }
  const why = `New ones would sell for about ${whole(loot)} XLM right now, so a pot has to hold more`;
  return { rule, ok: false, why };
}
