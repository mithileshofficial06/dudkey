/** The count of the whole mainnet ledger. It is made by scripts/census.ts. */

import type { Asset } from '@stellar/stellar-sdk';
import { pretty, toUnits } from './amount.ts';
import type { Report } from './report.ts';
import { dayOf } from './time.ts';

export interface Census {
  /** The ledger that was read. */
  ledger: number;
  readAt: string;
  entriesRead: number;
  /** How many tokens have at least so many holders, and what became of their issuers. */
  tokens: { holdersAtLeast: number; tokens: number; locked: number; gone: number }[];
  /** How many tokens have a lock that holds, and for how many a pot holds more than market.ts adds up. */
  pots: { holdersAtLeast: number; tokens: number; enough: { xlm: number; tokens: number }[] };
  /** The names that most accounts know. In capitals, each with the token that most of them hold. */
  names?: Record<string, Namesake>;
  /** Tokens whose issuer is locked, and of which more can be made all the same. */
  leaking: { token: string; holders: number; ways: { way: string; spender?: string }[] }[];
  /**
   * Tokens with a hundred holders or more whose team says, in a file on its website, that there
   * will never be more than `most`. Nothing holds it to that, and some have a larger supply.
   */
  promised: (Told & { supply: string; locked: boolean })[];
  /** Promises of earlier counts that the websites do not make any more. */
  withdrawn?: Omit<Told, 'confirmed' | 'before'>[];
}

export interface Namesake {
  token: string;
  holders: number;
}

/** What a team ties itself to: a number that never changes, or one that is never passed. */
export interface Said {
  /** The field `fixed_number`, the field `max_number`, or a sentence that means the second. */
  kind: 'fixed' | 'max' | 'sentence';
  most: string;
  readAt: string;
}

/** What the website of a team said about a token at the time `readAt`. */
export interface Told extends Said {
  token: string;
  site: string;
  /** Whether the website answered in this count. If not, this is what it said before. */
  confirmed: boolean;
  /** Other numbers that it gave in earlier counts, oldest first. */
  before?: Said[];
}

/**
 * Whether there is more than a website promised. Websites round their numbers, so this lets
 * one percent pass. A pot does not.
 */
export const isPassed = ({ most, supply }: { most: bigint; supply: bigint }) =>
  supply * 100n > most * 101n;

/** Who may take units of a token from its locked issuer, as far as this count knows. */
export const spendersAt = ({ leaking }: Census, token: string): string[] =>
  leaking
    .filter((one) => one.token === token)
    .flatMap(({ ways }) => ways.flatMap(({ spender }) => spender ?? []));

/** Another token with the same name and more holders, if there is one. Anybody can use a name. */
export function namesakeOf(
  { names }: Census,
  token: string,
  holders: number,
): Namesake | undefined {
  const known = names?.[token.split(':')[0]!.toUpperCase()];
  return known && known.token !== token && known.holders > holders ? known : undefined;
}

/** Anybody can call a token like the money of the network, and that one is on no list of tokens. */
export const isFakeXlm = (token: string): boolean => /^x[li1]m:/i.test(token);

/** The name of a token, wherever somebody could take it for another. "100 XLM" are real ones. */
export const called = (token: string | Asset): string =>
  `${isFakeXlm(String(token)) ? 'fake ' : ''}${String(token).split(':')[0]}`;

/** What people may take a token for, because of its name. Nothing, if it is the best known one. */
export function takenFor(token: string, namesake: Namesake | undefined): string | undefined {
  if (isFakeXlm(token)) return 'XLM of the network itself';
  return namesake && `${token.split(':')[0]} with ${thousands(namesake.holders)} holders`;
}

export interface Promised extends Pick<Told, 'site' | 'kind' | 'readAt' | 'confirmed'> {
  /** The most units that there will ever be, it says. */
  most: bigint;
}

export function promiseOf({ promised }: Census, token: string): Promised | undefined {
  const found = promised.find((one) => one.token === token);
  if (!found) return undefined;
  const { site, kind, most, readAt, confirmed } = found;
  return { site, kind, most: toUnits(most), readAt, confirmed };
}

/** What there is of a token, and what can still come. */
type Stock = Pick<Report, 'supply' | 'limit' | 'ways'>;

/** The promise, who made it, and what the ledger says to it. */
export function promiseInWords(promised: Promised, stock: Stock): string {
  const { site, kind, most, readAt, confirmed } = promised;
  const what = kind === 'fixed' ? `always ${pretty(most)}` : `never more than ${pretty(most)}`;
  // The day is ours and not that of the promise, which may be years old.
  const read = `read on ${dayOf(readAt)}${confirmed ? '' : ', and it has not answered since'}`;
  const so = kept(promised, stock);
  return `Its website, ${site}, ${confirmed ? 'promises' : 'promised'}: ${what} (${read}).${so && ` ${so}.`}`;
}

/** Whether a promise holds. That more can be made is not yet a promise broken. */
function kept({ kind, most }: Promised, { supply, limit, ways }: Stock): string {
  if (isPassed({ most, supply })) return 'There are more already';
  if (limit !== undefined && isPassed({ most, supply: limit })) {
    return 'What is still open would go past that';
  }
  const endless = ways.some(({ way }) => way !== 'offer' && way !== 'allowance');
  if (limit === undefined && endless) return 'But somebody can still make more than that';
  // Whoever says "always" has promised that there are no fewer either.
  if (kind === 'fixed' && supply * 100n < most * 99n) return `There are only ${pretty(supply)} now`;
  if (limit === undefined) return '';
  return limit > supply
    ? 'All that is still open stays within that'
    : 'That holds, as far as we can see';
}

/** The numbers that people care about, in words. */
export function summary({
  tokens,
  leaking,
  entriesRead,
  readAt,
  pots,
  promised,
}: Pick<Census, 'tokens' | 'leaking' | 'entriesRead' | 'readAt' | 'pots'> & {
  promised: { token: string; most: string; supply: string }[];
}) {
  const thousand = pots.enough.find(({ xlm }) => xlm === 1000)?.tokens ?? 0;
  const selling = leaking.filter(({ ways }) => ways.some(({ way }) => way === 'offer'));
  const passed = promised.filter(({ most, supply }) =>
    isPassed({ most: toUnits(most), supply: toUnits(supply) }),
  );
  /** Some have made dozens of tokens, so whoever counts promises counts them once. */
  const issuers = (of: { token: string }[]) =>
    thousands(new Set(of.map(({ token }) => token.split(':')[1])).size);
  return {
    /** Tokens that somebody holds and whose issuer is locked. */
    locked: thousands(tokens[0]!.locked),
    /** Those of them that can still grow. */
    leaking: thousands(leaking.length),
    /** The ones that an old offer still makes. */
    selling: thousands(selling.length),
    /** The others, which somebody else may make. */
    contracts: thousands(leaking.length - selling.length),
    /** The holders of the largest that is for sale. */
    holders: thousands(Math.max(0, ...selling.map(({ holders }) => holders))),
    /**
     * Millions of records that were read for it. What has changed lies in several files of the
     * archive until these are merged. So a later count can have fewer, although the ledger grows.
     */
    entries: thousands(Math.round(entriesRead / 1e6)),
    day: dayOf(readAt),
    /** Tokens that many hold and of which nobody can make more. */
    closed: thousands(pots.tokens),
    /** For how many percent of these a pot of 1,000 XLM is worth more than selling new ones. */
    covered: String(Math.round((thousand / pots.tokens) * 100)),
    /** Issuers whose website says how many there will be at most. */
    promising: issuers(promised),
    /** Those of them that have made more already. */
    broken: issuers(passed),
  };
}

export const thousands = (number: number) => pretty(BigInt(number) * 10_000_000n);
