/**
 * What this browser keeps between two visits: the keys of test tokens that were made
 * here, and the new key of a seal that is not finished. Nobody else gets to see them.
 */

import type { Asset } from '@stellar/stellar-sdk';
import { issuerOf } from '../../../src/token.ts';

/** A seal that somebody started. Without its new key nobody could finish it. */
export interface Plan {
  /** The secret of the new key. */
  fresh: string;
  refundTo: string;
  /** In units, as text. */
  xlm: string;
  /** How long the pot stays, counted from when it is filled. */
  days: number;
  most?: string;
}

interface Kept {
  /** The secret of the issuer, if this page made the token. */
  master?: string;
  /** The account that paid for the test token. */
  home?: string;
  plan?: Plan | undefined;
}

const nameOf = (token: Asset) => `dudkey ${token.getCode()}-${issuerOf(token)}`;

export function look(token: Asset): Kept {
  try {
    return JSON.parse(localStorage.getItem(nameOf(token)) ?? '{}');
  } catch {
    return {};
  }
}

export function put(token: Asset, change: Partial<Kept>): void {
  const all = JSON.stringify({ ...look(token), ...change });
  try {
    localStorage.setItem(nameOf(token), all);
  } catch (cause) {
    throw new Error('This browser keeps nothing. Leave the private window', { cause });
  }
}
