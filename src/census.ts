/** The count of the whole mainnet ledger. It is made by scripts/census.ts. */

import { pretty, toUnits } from './amount.ts';

export interface Census {
  /** The ledger that was read. */
  ledger: number;
  readAt: string;
  entriesRead: number;
  /** How many tokens have at least so many holders, and what became of their issuers. */
  tokens: { holdersAtLeast: number; tokens: number; locked: number; gone: number }[];
  /** Tokens whose issuer is locked, and of which more can be made all the same. */
  leaking: { token: string; holders: number; ways: { way: string; spender?: string }[] }[];
  /**
   * Tokens with a hundred holders or more whose team says, in a file on its website, that there
   * will never be more than `most`. Nothing holds it to that, and some have a larger supply.
   * If the website did not answer this time, `readAt` is the time when it last did.
   */
  promised: {
    token: string;
    site: string;
    most: string;
    supply: string;
    locked: boolean;
    readAt: string;
  }[];
}

/** Who may take units of a token from its locked issuer, as far as this count knows. */
export const spendersAt = ({ leaking }: Census, token: string): string[] =>
  leaking
    .filter((one) => one.token === token)
    .flatMap(({ ways }) => ways.flatMap(({ spender }) => spender ?? []));

export interface Promised {
  /** The website of the token's team. */
  site: string;
  /** The most units that there will ever be, it says. */
  most: bigint;
  /** When we read it there. */
  readAt: string;
}

export function promiseOf({ promised }: Census, token: string): Promised | undefined {
  const found = promised.find((one) => one.token === token);
  return found && { site: found.site, most: toUnits(found.most), readAt: found.readAt };
}

/** The numbers that people care about, in words. */
export function summary({ tokens, leaking, entriesRead, readAt }: Census) {
  const selling = leaking.filter(({ ways }) => ways.some(({ way }) => way === 'offer'));
  return {
    /** Tokens that somebody holds and whose issuer is locked. */
    locked: thousands(tokens[0]!.locked),
    /** Those of them that an old offer still makes. */
    selling: thousands(selling.length),
    /** The holders of the largest of these. */
    holders: thousands(Math.max(0, ...selling.map(({ holders }) => holders))),
    /** Millions of ledger entries that were read for it. */
    entries: thousands(Math.round(entriesRead / 1e6)),
    day: dayOf(readAt),
  };
}

export const dayOf = (time: string) =>
  new Date(time).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

export const thousands = (number: number) => pretty(BigInt(number) * 10_000_000n);
