/** All that can be said about a token on one page: who can make more, and what is bet on it. */

import type { Asset } from '@stellar/stellar-sdk';
import { fromUnits } from './amount.ts';
import { type Namesake, type Promised, namesakeOf, promiseOf } from './census.ts';
import { type Findings, type Way, find, inWords, limitOf, readIssuer, statsOf } from './find.ts';
import { type Net, type Network, Refused } from './network.ts';
import { flawOf, sum } from './money.ts';
import { type Pot, isWiped, readPots } from './pot.ts';
import { issuerOf } from './token.ts';

export type Verdict =
  /** We looked everywhere and found no way to make more. Money of the issuer says the same. */
  | 'sealed'
  /** We looked everywhere and found no way. Money says the same, but not the issuer's. */
  | 'backed'
  /** We looked everywhere and found no way to make more. Nobody has put money on it. */
  | 'locked'
  /** We found no way, but an old allowance may have escaped us. */
  | 'unsure'
  /** The issuer cannot sign any more. More can be made all the same. */
  | 'leaking'
  /** The issuer can make more whenever it likes. */
  | 'open'
  /** The issuer had put money on it, and somebody took it with a proof. */
  | 'broken';

export interface Report extends Findings {
  /** Goes up when something in here changes its meaning. */
  version: 1;
  /** CODE:ISSUER */
  token: string;
  network: Network['name'];
  verdict: Verdict;
  /**
   * What the clock of the network said when we began to ask, in Unix time. Nothing in here is older
   * than that. Not everything can be read from one ledger. `ledger` is the one with the issuer, and
   * offers, allowances, the supply and the pots are from that one or a newer one.
   */
  time: number;
  /** When the last count of the whole ledger was, which `namesake` and `promised` are from. */
  counted?: string;
  supply: bigint;
  /**
   * How many there can be at most: `supply`, and all that is still open. Nothing, if somebody can
   * make as many as they like, or if we could not look everywhere.
   */
  limit?: bigint | undefined;
  trustlines: number;
  /** Another token with the same name and more holders, as of the last count. */
  namesake?: Namesake | undefined;
  /** What the website of its team promises, as of the last count. */
  promised?: Promised | undefined;
  /** The money that says today that nobody can make more. */
  backing: Backing;
  /** How many pots of the issuer somebody has taken with a proof. This never goes down. */
  breaches: number;
  /** All pots of the token, oldest first. */
  pots: Pot[];
  /**
   * Whether anybody could have opened one. Mainnet has no pot contract yet, and testnet forgets
   * its own a few times a year. Then "no pots" says nothing about the token.
   */
  potContract: 'here' | 'not here' | 'wiped';
}

/** Units of XLM, by who has put them there. */
export interface Backing {
  issuer: bigint;
  /** Anybody else, such as an exchange that lists the token. */
  others: bigint;
  /** The day when the first of it may leave, in Unix time. */
  until?: number;
}

export async function inspect(net: Net, token: Asset, spenders: string[] = []): Promise<Report> {
  // Nothing in a report may be older than its clock. So the issuer is asked once more if a ledger
  // went by. Only then comes all that it could have changed before it was locked.
  const [{ ledger, time }, first] = await Promise.all([net.now(), readIssuer(net, token)]);
  const read = first.ledger < ledger ? await readIssuer(net, token) : first;
  const [findings, stats, { pots, potContract }] = await Promise.all([
    find(net, token, spenders, read),
    statsOf(net, token, read.ledger),
    potsOf(net, token, read.ledger),
  ]);
  if (!stats && findings.ways.some(({ way }) => way === 'reopen')) throw new NoSuchToken();
  const issuer = issuerOf(token);
  const name = `${token.getCode()}:${issuer}`;
  const { census } = net.network;
  const { supply, trustlines } = stats ?? { supply: 0n, trustlines: 0 };
  const said = {
    backing: backingOf(pots, issuer, supply, time),
    breaches: pots.filter(({ funder, state }) => funder === issuer && state === 'broken').length,
  };
  return {
    version: 1,
    token: name,
    network: net.network.name,
    verdict: judge({ ...findings, ...said }),
    time,
    supply,
    limit: findings.complete ? limitOf(findings.ways, supply) : undefined,
    trustlines,
    ...(census && { counted: census.readAt }),
    namesake: census && namesakeOf(census, name, trustlines),
    promised: census && promiseOf(census, name),
    ...said,
    pots,
    potContract,
    ...findings,
  };
}

/** The network answered, and it has never heard of this token. */
export class NoSuchToken extends Error {
  constructor() {
    super('Nobody has ever made this token, or the issuer is not written right');
  }
}

/** Whether a contract makes more by its own rules, and nobody else can. That may be the plan. */
export const byContract = (ways: Way[]) =>
  ways.length > 0 && ways.every((way) => way.way === 'admin' && way.who.startsWith('C'));

export function backingOf(pots: Pot[], issuer: string, supply: bigint, now: number): Backing {
  const good = pots.filter((pot) => !flawOf(pot, supply, now));
  return {
    issuer: sum(good.filter(({ funder }) => funder === issuer)),
    others: sum(good.filter(({ funder }) => funder !== issuer)),
    ...(good.length > 0 && { until: Math.min(...good.map(({ ends }) => ends)) }),
  };
}

export function judge({
  ways,
  complete,
  backing,
  breaches,
}: Pick<Report, 'ways' | 'complete' | 'backing' | 'breaches'>): Verdict {
  // Money cannot make up for places where nobody has looked.
  if (ways.length === 0 && complete) {
    if (backing.issuer > 0n) return 'sealed';
    if (backing.others > 0n) return 'backed';
  }
  if (breaches > 0) return 'broken';
  if (ways.some(({ way }) => way === 'sign')) return 'open';
  if (ways.length > 0) return 'leaking';
  return complete ? 'locked' : 'unsure';
}

/** Tokens do not say where they live. Mainnet comes first if both know the token. */
export async function homeOf(token: Asset, mainnet: Net, testnet: Net): Promise<Net> {
  const hasToken = async (net: Net) => (await statsOf(net, token)) !== undefined;
  const hasIssuer = async (net: Net) => (await net.account(issuerOf(token))) !== undefined;
  // One key can have an account on both. The token itself says more, if anybody holds it.
  for (const knows of [hasToken, hasIssuer]) {
    const onTestnet = knows(testnet);
    onTestnet.catch(() => {}); // A token of mainnet does not care whether testnet is there.
    if (await knows(mainnet)) return mainnet;
    if (await onTestnet) return testnet;
  }
  return mainnet;
}

/**
 * A report, or a decision with its report, as plain JSON. Amounts are bigints in units of
 * 0.0000001 here, and decimal text there: 10000000000n becomes "1000".
 */
export const toJson = (answer: object): string =>
  JSON.stringify(
    answer,
    (key, value: unknown) => {
      if (typeof value === 'bigint') return fromUnits(value);
      if (key !== 'ways' || !Array.isArray(value)) return value;
      return value.map((way: Way) => ({ ...way, words: inWords(way) }));
    },
    2,
  );

/** Any other refusal than a missing contract is an error: "no pots" would be a guess. */
async function potsOf(
  net: Net,
  token: Asset,
  since: number,
): Promise<Pick<Report, 'pots' | 'potContract'>> {
  if (!net.network.pot) return { pots: [], potContract: 'not here' };
  try {
    return { pots: await readPots(net, token, since), potContract: 'here' };
  } catch (error) {
    if (error instanceof Refused && (await isWiped(net))) return { pots: [], potContract: 'wiped' };
    throw error;
  }
}
