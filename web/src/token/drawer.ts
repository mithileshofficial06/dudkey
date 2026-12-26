/**
 * What this browser keeps between two visits: the keys of test tokens that were made
 * here, and the new key of a seal that is not finished. Nobody else gets to see them.
 */

import type { Asset } from '@stellar/stellar-sdk';
import type { Net } from '../../../src/network.ts';
import type { Plan } from '../../../src/plan.ts';
import { issuerOf } from '../../../src/token.ts';

export type { Plan };

/** Something that is on the ledger, with its transaction. */
export interface Done {
  what: string;
  hash: string;
}

interface Kept {
  /** The secret of the issuer, if this page made the token. */
  master?: string;
  /** The secret of whoever has all units of the test token. */
  holder?: string;
  /** The account that paid for the test token. */
  home?: string;
  /** A seal that somebody started. Without its new key nobody could finish it. */
  plan?: Plan | undefined;
  /** What came of it so far, for whoever goes on with it. */
  done?: Done[] | undefined;
}

const nameOf = ({ network }: Net, token: Asset) =>
  `dudkey ${network.name} ${token.getCode()}-${issuerOf(token)}`;

export function look(net: Net, token: Asset): Kept {
  try {
    return JSON.parse(localStorage.getItem(nameOf(net, token)) ?? '{}');
  } catch {
    // Without a drawer nothing gets sealed: `put` comes before the first signature.
    return {};
  }
}

export function put(net: Net, token: Asset, change: Partial<Kept>): void {
  const all = JSON.stringify({ ...look(net, token), ...change });
  try {
    localStorage.setItem(nameOf(net, token), all);
  } catch (cause) {
    throw new Error('This browser keeps nothing. Leave the private window', { cause });
  }
}

/** Runs `task` unless another tab is at the same token. Two new keys would lock each other out. */
export async function alone(net: Net, token: Asset, task: () => Promise<void>): Promise<void> {
  if (!navigator.locks) return task();
  await navigator.locks.request(nameOf(net, token), { ifAvailable: true }, async (lock) => {
    if (!lock) throw new Error('Another tab is at this token. Go on there, or close it');
    await task();
  });
}
