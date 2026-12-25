/** The networks as the command line uses them. */

import type { Asset } from '@stellar/stellar-sdk';
import count from '../../data/mainnet-census.json' with { type: 'json' };
import type { Census } from '../census.ts';
import { MAINNET, Net, TESTNET } from '../network.ts';
import { homeOf } from '../report.ts';
import { flags } from './options.ts';

export const testnet = new Net(TESTNET);
export const mainnet = new Net({ ...MAINNET, census: count as Census });

/** Where to look for a token: where somebody says, or else where it is known. */
export async function netOf(token: Asset): Promise<Net> {
  if (flags.mainnet && flags.testnet) throw new Error('A token is on one network, not on two.');
  if (flags.mainnet) return mainnet;
  return flags.testnet ? testnet : homeOf(token, mainnet, testnet);
}
