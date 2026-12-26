/** What became of a sale with a warranty: where it stands now, and how it got there. */

import { scValToNative } from '@stellar/stellar-sdk';
import { type Net, val } from './network.ts';
import type { Pot } from './pot.ts';
import { type Sale, warrantyContract } from './warranty.ts';

export type Stand =
  /** Nobody has bought yet. */
  | 'for sale'
  /** Somebody has bought, and what stayed back waits. */
  | 'waiting'
  /** Somebody took the pot in time. The buyer can have the money, as soon as anybody asks. */
  | 'broken'
  /** The time is over and nobody took the pot. The seller can have it, as soon as anybody asks. */
  | 'over';

/**
 * Goes by the same rule as `settle` in contracts/warranty: a proof has to come before the last
 * second, and not in it. That the time is over pays nobody yet.
 */
export function standOf({ buyer, until }: Sale, { broken }: Pot, now: number): Stand {
  if (!buyer) return 'for sale';
  if (broken && broken.at < until) return 'broken';
  return now < until ? 'waiting' : 'over';
}

export interface Chapter {
  what: 'offered' | 'bought' | 'settled' | 'withdrawn';
  transaction: string;
  /** When its ledger was closed, such as 2026-12-25T17:33:24Z. */
  time: string;
  /** Whether the promise had held, if this is how the sale ended. */
  held?: boolean;
}

/** A server looks through this many ledgers at once. */
const LEDGERS_AT_ONCE = 10_000;

/**
 * The transactions of a sale, oldest first. The network keeps them on a list for about a week. So
 * nothing here means that nobody knows any more, and not that nothing happened.
 */
export async function storyOf(net: Net, sale: number): Promise<Chapter[]> {
  const { latestLedger, oldestLedger } = await net.ask((server) => server.getHealth());
  const topics = [['*', '*', val.u32(sale).toXDR('base64')]];
  const filters = [{ type: 'contract' as const, contractIds: [warrantyContract(net)], topics }];
  const starts: number[] = [];
  // A ledger may leave the list while we ask.
  for (let at = oldestLedger + 20; at <= latestLedger; at += LEDGERS_AT_ONCE) starts.push(at);
  const pages = await Promise.all(
    starts.map((startLedger) => {
      const endLedger = Math.min(startLedger + LEDGERS_AT_ONCE, latestLedger + 1);
      return net.ask((server) => server.getEvents({ startLedger, endLedger, filters, limit: 20 }));
    }),
  );
  return pages
    .flatMap(({ events }) => events)
    .map(({ topic, value, txHash, ledgerClosedAt }) => {
      const { held } = scValToNative(value) as { held?: boolean };
      return {
        what: scValToNative(topic[0]!) as Chapter['what'],
        transaction: txHash,
        time: ledgerClosedAt,
        ...(held !== undefined && { held }),
      };
    });
}
