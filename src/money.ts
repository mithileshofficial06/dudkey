/**
 * Which money counts behind a promise, and why the rest does not. Sellers, buyers, the badge, the
 * pages and the command line all ask here, so that none of them says something else.
 */

import { pretty } from './amount.ts';
import { called } from './census.ts';
import { type Pot, mostFor, stands } from './pot.ts';
import type { Report } from './report.ts';
import { dayAt } from './time.ts';

/** What speaks against a pot. */
export type Flaw =
  /** It allows for far more tokens than there are. */
  | 'above'
  /** It can leave before the time is over for which somebody needs it. */
  | 'short'
  /** It allows for fewer tokens than there are already. */
  | 'below'
  /** Its time is over, so it can leave at any moment. */
  | 'over'
  /** Somebody has won it with a proof. */
  | 'taken'
  /** Its time was over, and it went back. */
  | 'back';

/** What somebody asks of a pot, beyond that it counts at all today. */
export interface Need {
  /** It has to stay for so many seconds from now. */
  time: number;
  /** It may allow for so many units at most. Without this, for about as many as there are. */
  most?: bigint | undefined;
}

/**
 * Nothing, if the pot counts. Without a `need` that means: the money has to stay for now, and it
 * never promised fewer units than there are.
 */
export function flawOf(pot: Pot, supply: bigint, now: number, need?: Need): Flaw | undefined {
  if (pot.state === 'broken') return 'taken';
  if (pot.state === 'refunded') return 'back';
  if (!stands(pot, now)) return 'over';
  if (pot.most < supply) return 'below';
  if (!need) return undefined;
  if (pot.most > (need.most ?? mostFor(supply))) return 'above';
  return pot.ends < now + need.time ? 'short' : undefined;
}

/** A pot with its number, and what speaks against it. */
export interface Judged {
  number: number;
  pot: Pot;
  flaw?: Flaw;
}

export const judgeAll = (
  { pots, supply, time }: Pick<Report, 'pots' | 'supply' | 'time'>,
  need?: Need,
): Judged[] =>
  pots.map((pot, number) => {
    const flaw = flawOf(pot, supply, time, need);
    return { number, pot, ...(flaw && { flaw }) };
  });

/** The money that says today that nobody can make more. */
export const countsToday = (report: Pick<Report, 'pots' | 'supply' | 'time'>): Pot[] =>
  judgeAll(report).flatMap(({ pot, flaw }) => (flaw ? [] : [pot]));

export const sum = (pots: Pot[]): bigint => pots.reduce((all, { xlm }) => all + xlm, 0n);

/** Each pot is won on its own, so nobody gets the money of two with one proof. */
export const inPots = (pots: Pot[]): string =>
  `${pretty(sum(pots))} XLM${pots.length > 1 ? ` in ${pots.length} pots` : ''}`;

/** Money that is still there says more than money that was. */
const ORDER: Flaw[] = ['above', 'short', 'below', 'over', 'taken', 'back'];

/** Of all the money that does not count, the one that people will ask about. */
export function mainFlaw(judged: Judged[]): (Judged & { flaw: Flaw }) | undefined {
  const flawed = judged.filter((one): one is Judged & { flaw: Flaw } => one.flaw !== undefined);
  const rank = ({ flaw }: { flaw: Flaw }) => ORDER.indexOf(flaw);
  return flawed.sort((a, b) => rank(a) - rank(b) || Number(b.pot.xlm - a.pot.xlm))[0];
}

/** In a sentence. */
export function explain(
  { number, pot, flaw }: Judged & { flaw: Flaw },
  { token, supply }: Pick<Report, 'token' | 'supply'>,
): string {
  const code = called(token);
  const xlm = `${pretty(pot.xlm)} XLM`;
  const has = `Pot ${number} has ${xlm}, but`;
  switch (flaw) {
    case 'above':
      return `${has} it allows for up to ${pretty(pot.most)} ${code}, and there are ${pretty(supply)}`;
    case 'short':
      return `${has} only until ${dayAt(pot.ends)}`;
    case 'below':
      return `${has} it allows for ${pretty(pot.most)} ${code}, and there are ${pretty(supply)} already`;
    case 'over':
      return `${has} since ${dayAt(pot.ends)} it can leave at any time`;
    case 'taken':
      return `Somebody has won the ${xlm} of pot ${number} with a proof`;
    case 'back':
      return `The ${xlm} of pot ${number} went back, after nobody had won them`;
  }
}

/** Why no money counts for a token today, in a few words. A badge has room for no more. */
export function noMoney(report: Report): string {
  if (report.potContract === 'not here') return 'No money on it. Pots are on testnet only';
  if (report.potContract === 'wiped') return 'No money on it since testnet was reset';
  const main = mainFlaw(judgeAll(report));
  if (!main) return 'Nobody has put money on it';
  const xlm = `${pretty(main.pot.xlm)} XLM`;
  switch (main.flaw) {
    case 'below':
      return `${xlm} on it do not count. There are more than promised`;
    case 'over':
      return `${xlm} on it can leave at any time`;
    case 'taken':
      return `Somebody won ${xlm} with a proof before`;
    default:
      return `${xlm} on it went back`;
  }
}
