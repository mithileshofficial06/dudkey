/** All that can be said about a token on one page: who can make more, and what is bet on it. */

import type { Asset } from '@stellar/stellar-sdk';
import { fromUnits } from './amount.ts';
import { type Namesake, type Promised, namesakeOf, promiseOf } from './census.ts';
import { type Findings, type Way, find, inWords, statsOf } from './find.ts';
import { type Net, type Network, Refused } from './network.ts';
import { type Pot, isWiped, readPots, vouches } from './pot.ts';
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
  /** When the network closed the ledger that this is from, in Unix time. */
  time: number;
  supply: bigint;
  trustlines: number;
  /** Another token with the same name and more holders, as of the last count. */
  namesake?: Namesake | undefined;
  /** What the website of its team promises, as of the last count. */
  promised?: Promised | undefined;
  /** The money that says today that nobody can make more. */
  backing: Backing;
  /** How many pots of the issuer somebody has taken with a proof. This never goes down. */
  breaches: number;
  /** All pots of the token, oldest first. Mainnet has none yet. */
  pots: Pot[];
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
  const [findings, stats, pots, { time }] = await Promise.all([
    find(net, token, spenders),
    statsOf(net, token),
    net.network.pot ? potsOf(net, token) : [],
    net.now(),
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
    trustlines,
    namesake: census && namesakeOf(census, name, trustlines),
    promised: census && promiseOf(census, name),
    ...said,
    pots,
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
  const good = pots.filter((pot) => vouches(pot, supply, now));
  const sum = (some: Pot[]) => some.reduce((all, { xlm }) => all + xlm, 0n);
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

/** The report as plain JSON. Amounts are strings, because they can be larger than a number. */
export function toJson(report: Report): string {
  const ways = report.ways.map((way) => ({ ...way, words: inWords(way) }));
  return JSON.stringify(
    { ...report, ways },
    (_, value: unknown) => (typeof value === 'bigint' ? fromUnits(value) : value),
    2,
  );
}

/**
 * Testnet forgets everything a few times a year, and the pot contract with it. Then there are
 * no pots. Any other refusal is an error: "no pots" would be a guess.
 */
async function potsOf(net: Net, token: Asset): Promise<Pot[]> {
  try {
    return await readPots(net, token);
  } catch (error) {
    if (error instanceof Refused && (await isWiped(net))) return [];
    throw error;
  }
}
