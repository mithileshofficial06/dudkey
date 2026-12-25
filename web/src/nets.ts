/** The networks as the pages use them. */

import { type Asset, Keypair } from '@stellar/stellar-sdk';
import potCode from '../../artifacts/dudkey_pot.wasm?url';
import warrantyCode from '../../artifacts/dudkey_warranty.wasm?url';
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
import { issuerOf } from '../../src/token.ts';
import { deployWarranty } from '../../src/warranty.ts';
import { lastCount } from './census.ts';

/** A visitor should not have to wait as long as a script for a network that is gone. */
export const brisk = (network: Network) => Object.assign(new Net(network), { patience: 6 });

export const TEST = brisk(TESTNET);

let main: Promise<Net> | undefined;

/** Mainnet, with what the last count found out, unless that does not arrive. */
export function mainnet(): Promise<Net> {
  main ??= lastCount()
    .then((census) => ({ ...MAINNET, census }))
    .catch(() => MAINNET)
    .then(brisk);
  return main;
}

type Name = Network['name'];

/**
 * What the address of a page asks for: ?CODE-ISSUER, then the network if it matters, then
 * everybody who may have an old allowance: ?CODE-ISSUER&testnet&spender=G...
 */
export function asked(): { text: string; network: Name | undefined; spenders: string[] } {
  const query = new URLSearchParams(location.search);
  const [text = ''] = query.keys();
  const network = (['testnet', 'mainnet'] as const).find((name) => query.has(name));
  return { text, network, spenders: query.getAll('spender') };
}

/** An address that asks for the same token again, on the same network. */
export const addressOf = (token: Asset, network: Name, spenders: string[] = []) =>
  `?${[
    `${token.getCode()}-${issuerOf(token)}`,
    network,
    ...spenders.map((spender) => `spender=${spender}`),
  ].join('&')}`;

/** Where a token lives. We look it up if nobody says it. */
export async function netOf(token: Asset, network?: Name): Promise<Net> {
  if (network === 'testnet') return TEST;
  return network ? mainnet() : homeOf(token, await mainnet(), TEST);
}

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
  return (await deployPot(net, await payer(), await load(potCode))).created;
}

/** The same with the warranty, which relies on the pot contract. Says what it had to do. */
export async function restoreContracts(
  net: Net,
  payer: () => Promise<Party>,
): Promise<[what: string, answer: Answer][]> {
  const pot = await restorePot(net, payer, () => {});
  if (!pot) return [];
  const { created } = await deployWarranty(net, await payer(), await load(warrantyCode));
  return [
    ['The pot contract, put back after a reset of testnet', pot],
    ['The warranty, put back as well', created],
  ];
}

const load = async (url: string) => new Uint8Array(await (await fetch(url)).arrayBuffer());
