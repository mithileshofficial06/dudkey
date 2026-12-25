/**
 * A seal that somebody has started, with all that a second run needs to finish the same one.
 * It is written down before anybody signs. The new key in it is the only one that can go on,
 * so it stays where it was made: in a file of this computer, or in the browser.
 */

import { Keypair } from '@stellar/stellar-sdk';
import type { SealOptions } from './seal.ts';

export interface Plan {
  /** The secret of the new key. */
  fresh: string;
  refundTo: string;
  /** Units of XLM, as text. */
  xlm: string;
  /** For how many days somebody asked. */
  days: number;
  /** When that is over, in Unix time. A second run must not count the days again. */
  ends: number;
  /** Units of the token, as text. Only where the public count may miss some. */
  most?: string;
  /** Addresses that may have an old allowance. */
  spenders: string[];
  /** The transactions so far. */
  done?: Done[];
}

export interface Done {
  what: string;
  transaction?: string | undefined;
}

export const DAY = 24 * 60 * 60;

/** Ends that many days from now. A plan that asked for the same before keeps its end. */
export function endOf(days: number, now: number, before?: Plan): number {
  return before?.days === days && before.ends > now ? before.ends : now + days * DAY;
}

/** What the plan asks for, in the form that `seal` takes. */
export function optionsOf(plan: Plan): Omit<SealOptions, 'keys' | 'ask'> {
  const { fresh, refundTo, xlm, ends, most, spenders } = plan;
  return {
    fresh: Keypair.fromSecret(fresh),
    refundTo,
    pot: { xlm: BigInt(xlm), ends, ...(most !== undefined && { most: BigInt(most) }) },
    spenders,
  };
}
