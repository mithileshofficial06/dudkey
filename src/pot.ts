/** The pot contract: money behind the promise that no more of a token will be made. */

import { Address, Asset, Contract, Operation, hash, xdr } from '@stellar/stellar-sdk';
import { type Answer, type Net, type Party, invoke, val } from './network.ts';
import { contractOf } from './token.ts';

/** How somebody shows that more can still be made. */
export type Proof =
  /** Somebody can still sign for the issuer. The new unit goes to `to`. */
  | { by: 'issuer'; to: string }
  /** `spender` can still take from the issuer. The new unit goes to `to`. */
  | { by: 'allowance'; spender: string; to: string }
  /** The token's contract obeys somebody other than the issuer. */
  | { by: 'admin' }
  /** These holders own more than was promised. Nobody has to sign. */
  | { by: 'holders'; holders: string[] };

export interface Terms {
  /** Who pays. If the issuer pays, it signs the promise itself. */
  funder: string;
  /** Where the money goes if nobody wins it. */
  refundTo: string;
  /** No more units than this will ever exist. */
  most: bigint;
  /** The money, in units of XLM. */
  xlm: bigint;
  /** Unix time. */
  ends: number;
}

export interface Pot extends Terms {
  issuer: string;
  state: 'open' | 'broken' | 'refunded';
  /** Who proved the promise false, with which proof, and when. */
  broken?: { finder: string; how: Proof['by']; at: number };
}

export function potContract(net: Net): string {
  if (net.network.pot) return net.network.pot;
  throw new Error('The pot contract is only on testnet. It has not been audited.');
}

/** Testnet is wiped a few times a year, and the contract with it. */
export async function isWiped(net: Net): Promise<boolean> {
  const instance = new Contract(potContract(net)).getFootprint();
  return (await net.ask((server) => server.getLedgerEntries(instance))).entries.length === 0;
}

/** Puts a new pot contract on the network. It has no owner, so it does not matter who pays. */
export async function deployPot(net: Net, payer: Party, wasm: Uint8Array) {
  const mustWork = (what: string, answer: Answer) => {
    if (!answer.ok) throw new Error(`${what}: ${answer.said}`);
    return answer;
  };
  const upload = mustWork('upload', await net.call(payer, Operation.uploadContractWasm({ wasm })));
  const create = Operation.createCustomContract({
    address: new Address(payer.address),
    wasmHash: hash(wasm),
    constructorArgs: [val.address(Asset.native().contractId(net.network.passphrase))],
  });
  const created = mustWork('create', await net.call(payer, create));
  net.network.pot = String(created.value);
  return { pot: net.network.pot, upload, created };
}

export function openPot(net: Net, token: Asset, terms: Terms): xdr.Operation {
  return invoke(
    potContract(net),
    'open',
    val.address(terms.funder),
    val.address(terms.refundTo),
    val.address(contractOf(net, token)),
    val.i128(terms.most),
    val.i128(terms.xlm),
    val.u64(terms.ends),
  );
}

export function claimPot(
  net: Net,
  token: Asset,
  number: number,
  finder: string,
  proof: Proof,
): xdr.Operation {
  return invoke(
    potContract(net),
    'claim',
    val.address(contractOf(net, token)),
    val.u32(number),
    val.address(finder),
    proofValue(proof),
  );
}

export function refundPot(net: Net, token: Asset, number: number): xdr.Operation {
  const contract = val.address(contractOf(net, token));
  return invoke(potContract(net), 'refund', contract, val.u32(number));
}

/** All pots a token has had, oldest first. */
export async function readPots(net: Net, token: Asset): Promise<Pot[]> {
  const contract = val.address(contractOf(net, token));
  const count = Number(await net.read(potContract(net), 'count', contract));
  const numbers = Array.from({ length: count }, (_, number) => number);
  const pots: Pot[] = [];
  // Anybody can open pots, so there may be many. A few at a time keep the server happy.
  while (numbers.length > 0) {
    const batch = numbers.splice(0, 20).map(async (number) => {
      const stored = await net.read(potContract(net), 'pot', contract, val.u32(number));
      return potFrom(stored as StoredPot);
    });
    pots.push(...(await Promise.all(batch)));
  }
  return pots;
}

interface StoredPot {
  issuer: string;
  most: bigint;
  xlm: bigint;
  funder: string;
  refund_to: string;
  ends: bigint;
  state: ['Open'] | ['Refunded'] | ['Broken', { finder: string; how: Proof['by']; at: bigint }];
}

function potFrom({ issuer, most, xlm, funder, refund_to, ends, state }: StoredPot): Pot {
  const pot = { issuer, most, xlm, funder, refundTo: refund_to, ends: Number(ends) };
  if (state[0] === 'Broken') {
    const [, { finder, how, at }] = state;
    return { ...pot, state: 'broken', broken: { finder, how, at: Number(at) } };
  }
  return { ...pot, state: state[0] === 'Open' ? 'open' : 'refunded' };
}

function proofValue(proof: Proof): xdr.ScVal {
  switch (proof.by) {
    case 'issuer':
      return val.variant('Issuer', val.address(proof.to));
    case 'allowance':
      return val.variant('Allowance', val.address(proof.spender), val.address(proof.to));
    case 'admin':
      return val.variant('Admin');
    case 'holders':
      return val.variant('Holders', xdr.ScVal.scvVec(proof.holders.map(val.address)));
  }
}
