/** All that can be said about a token on one page: who can make more, and what is bet on it. */

import type { Asset } from '@stellar/stellar-sdk';
import { fromUnits } from './amount.ts';
import { type Promised, promiseOf } from './census.ts';
import { type Findings, type Way, find, inWords, statsOf } from './find.ts';
import { type Net, type Network, Refused } from './network.ts';
import { type Pot, readPots } from './pot.ts';
import { issuerOf } from './token.ts';

export type Verdict =
  /** We found no way to make more, and money of the issuer says the same. */
  | 'sealed'
  /** We found no way to make more. No money of the issuer says so. */
  | 'locked'
  /** The issuer cannot sign any more. More can be made all the same. */
  | 'leaking'
  /** The issuer can make more whenever it likes. */
  | 'open'
  /** The issuer had put money on it, and somebody took it by making more. */
  | 'broken';

export interface Report extends Findings {
  /** CODE:ISSUER */
  token: string;
  network: Network['name'];
  verdict: Verdict;
  supply: bigint;
  trustlines: number;
  /** What the website of its team promises, as of the last count. */
  promised?: Promised | undefined;
  /** All pots of the token, oldest first. Mainnet has none yet. */
  pots: Pot[];
}

export async function inspect(net: Net, token: Asset, spenders: string[] = []): Promise<Report> {
  const [findings, stats, pots] = await Promise.all([
    find(net, token, spenders),
    statsOf(net, token),
    net.network.pot ? potsOrNone(net, token) : [],
  ]);
  if (!stats && findings.ways.some(({ way }) => way === 'reopen')) {
    throw new Error('Nobody has ever made this token. Is the issuer right?');
  }
  const name = `${token.getCode()}:${issuerOf(token)}`;
  const { census } = net.network;
  return {
    token: name,
    network: net.network.name,
    verdict: judge(findings.ways, pots, issuerOf(token), stats?.supply),
    supply: stats?.supply ?? 0n,
    trustlines: stats?.trustlines ?? 0,
    promised: census && promiseOf(census, name),
    pots,
    ...findings,
  };
}

/** Whether the money is still there, and has to stay there. */
export const stands = ({ state, ends }: Pot, now = Date.now() / 1000) =>
  state === 'open' && ends > now;

export function judge(ways: Way[], pots: Pot[], issuer: string, supply = 0n): Verdict {
  // Anybody can open a pot. Only the issuer can promise something about its token.
  const own = pots.filter(({ funder }) => funder === issuer);
  const holds = (pot: Pot) => stands(pot) && pot.most >= supply;
  if (ways.length === 0 && own.some(holds)) return 'sealed';
  if (own.some(({ state }) => state === 'broken')) return 'broken';
  if (ways.some(({ way }) => way === 'sign')) return 'open';
  return ways.length > 0 ? 'leaking' : 'locked';
}

/** Tokens do not say where they live. Mainnet comes first if both know the issuer. */
export async function homeOf(token: Asset, mainnet: Net, testnet: Net): Promise<Net> {
  const issuer = issuerOf(token);
  const onTestnet = testnet.account(issuer);
  onTestnet.catch(() => {}); // A token of mainnet does not care whether testnet is there.
  if (await mainnet.account(issuer)) return mainnet;
  return (await onTestnet) ? testnet : mainnet;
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

/** Testnet forgets everything a few times a year, and the pot contract with it. */
async function potsOrNone(net: Net, token: Asset): Promise<Pot[]> {
  try {
    return await readPots(net, token);
  } catch (error) {
    if (error instanceof Refused) return [];
    throw error;
  }
}
