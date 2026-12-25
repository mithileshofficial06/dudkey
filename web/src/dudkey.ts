/**
 * What this page knows about a token, for the code of others:
 *
 *   import { check } from 'https://mithileshofficial06.github.io/dudkey/dudkey.js'
 *   const { verdict, ways, pots } = await check('CODE-ISSUER')
 */

import { badge } from '../../src/badge.ts';
import { type Report, inspect } from '../../src/report.ts';
import { parseToken } from '../../src/token.ts';
import { netOf } from './nets.ts';

export type { Report };
export { badge };

export interface Options {
  /** Looks on testnet, even if mainnet has an issuer with the same address. */
  testnet?: boolean;
  /** Addresses that may have an allowance older than the network remembers. */
  spenders?: string[];
}

/**
 * Reads the ledger. Takes a token of mainnet or testnet, as CODE:ISSUER or CODE-ISSUER.
 * Amounts are bigints, in units of 0.0000001.
 */
export async function check(
  token: string,
  { testnet = false, spenders = [] }: Options = {},
): Promise<Report> {
  const asset = parseToken(token);
  return inspect(await netOf(asset, testnet), asset, spenders);
}
