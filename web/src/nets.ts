/** The networks as the pages use them. */

import { type Asset, Keypair } from '@stellar/stellar-sdk';
import potCode from '../../artifacts/dudkey_pot.wasm?url';
import {
  type Answer,
  MAINNET,
  Net,
  type Network,
  type Party,
  TESTNET,
  own,
} from '../../src/network.ts';
import { deployPot, isWiped } from '../../src/pot.ts';
import { homeOf } from '../../src/report.ts';
import { lastCount } from './census.ts';

/** A visitor should not have to wait as long as a script for a network that is gone. */
export const brisk = (network: Network) => Object.assign(new Net(network), { patience: 6 });

export const TEST = brisk(TESTNET);

let main: Promise<Net> | undefined;

/** Mainnet, with what the last count found out. The page came with an earlier one. */
export function mainnet(): Promise<Net> {
  main ??= lastCount()
    .then((census) => ({ ...MAINNET, census }))
    .catch(() => MAINNET)
    .then(brisk);
  return main;
}

/** The token in the address of a page: ?CODE-ISSUER, or ?CODE-ISSUER&testnet. */
export function asked(): { text: string; testnet: boolean } {
  const [text = '', ...flags] = new URLSearchParams(location.search).keys();
  return { text, testnet: flags.includes('testnet') };
}

/** Where a token lives. Testnet has to be asked for only if mainnet has the same issuer. */
export const netOf = async (token: Asset, testnet: boolean): Promise<Net> =>
  testnet ? TEST : homeOf(token, await mainnet(), TEST);

/** Somebody new with 10,000 XLM from the testnet tap. */
export async function newcomer(net: Net): Promise<Party> {
  const somebody = own(Keypair.random());
  await net.fund(somebody.address);
  return somebody;
}

/** Testnet is wiped a few times a year. Then the first visitor puts the pot contract back. */
export async function restorePot(
  net: Net,
  payer: () => Promise<Party>,
  before: () => void,
): Promise<Answer | undefined> {
  if (!(await isWiped(net))) return undefined;
  before();
  const code = await (await fetch(potCode)).arrayBuffer();
  return (await deployPot(net, await payer(), new Uint8Array(code))).created;
}
