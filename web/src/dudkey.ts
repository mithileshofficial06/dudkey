/**
 * What this page knows about a token, for the code of others:
 *
 *   import { check } from 'https://mithileshofficial06.github.io/dudkey/dudkey.js'
 *   const { verdict, complete, ways, backing } = await check('CODE-ISSUER')
 */

import { badge } from '../../src/badge.ts';
import type { Network } from '../../src/network.ts';
import { type Report, inspect, toJson } from '../../src/report.ts';
import { parseToken } from '../../src/token.ts';
import { netOf } from './nets.ts';

export type { Report };
export { badge, toJson };

export interface Options {
  /** Where to look. If you leave it out, we look up which network knows the token. */
  network?: Network['name'];
  /** Addresses that may have an allowance older than the network remembers. */
  spenders?: string[];
}

/**
 * Reads the ledger. Takes a token of mainnet or testnet, as CODE:ISSUER or CODE-ISSUER.
 * Amounts are bigints, in units of 0.0000001. `toJson` turns them into decimal text.
 */
export async function check(
  token: string,
  { network, spenders = [] }: Options = {},
): Promise<Report> {
  const asset = parseToken(token);
  return inspect(await netOf(asset, network), asset, spenders);
}
