/**
 * What a thief could get. Whoever can make more of a token can show it and take the pot, or say
 * nothing and sell. So a pot only means something if it is worth more than silence.
 */

import type { Asset } from '@stellar/stellar-sdk';
import { toUnits } from './amount.ts';
import { type Offer, RECORDS_PER_PAGE, getJson, pagesOf, type Page } from './horizon.ts';
import type { Net } from './network.ts';

/**
 * XLM that waits for new units of a token right now, on the markets of the network itself: all
 * that others offer for them, at whatever price, and all that lies in the pool. Somebody who
 * makes as many as they like can take as good as all of it.
 *
 * It is never less than that. Markets against other tokens, exchanges that are made of contracts,
 * and those that are not on the ledger at all come on top.
 */
export const lootOf = async (net: Net, token: Asset, since = 0): Promise<bigint> =>
  (await marketOf(net, token, since)).xlm;

/**
 * The same, with what of it lies in the pool, and what the largest single offer pays. All of it is
 * at least as new as the ledger `since`.
 */
export async function marketOf(net: Net, token: Asset, since = 0) {
  const { horizon } = net.network;
  const name = `${token.getCode()}:${token.getIssuer()}`;
  let [offered, largest, pool] = [0n, 0n, 0n];
  const bids = `${horizon}/offers?selling=native&buying=${name}&limit=${RECORDS_PER_PAGE}`;
  for await (const offers of pagesOf<Offer>(bids, since)) {
    for (const { amount } of offers) {
      const xlm = toUnits(amount);
      offered += xlm;
      if (xlm > largest) largest = xlm;
    }
  }
  const pools: Page<{ reserves: { asset: string; amount: string }[] }> = await getJson(
    `${horizon}/liquidity_pools?reserves=native,${name}`,
    since,
  );
  for (const { reserves } of pools._embedded.records) {
    for (const { asset, amount } of reserves) if (asset === 'native') pool += toUnits(amount);
  }
  return { xlm: offered + pool, pool, largest };
}
