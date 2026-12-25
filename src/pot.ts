/** The pot contract: money behind the promise that no more of a token will be made. */

import { Address, type Asset, Contract, scValToNative, xdr } from '@stellar/stellar-sdk';
import { type Net, type Party, deploy, invoke, val, xlmContract } from './network.ts';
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

/** Whether the money is there and has to stay for now. `now` is the time of the ledger. */
export const stands = ({ state, ends }: Pot, now: number) => state === 'open' && ends > now;

/**
 * Whether the money of a pot says today that nobody can make more: it has to stay, and it
 * never promised fewer units than there are. Whatever counts money asks this and nothing else.
 */
export const vouches = (pot: Pot, supply: bigint, now: number) =>
  stands(pot, now) && pot.most >= supply;

/**
 * How many units a promise may allow for if there are so many now. Anybody can send some to the
 * issuer, which burns them, so it may be a little more than there are.
 */
export const mostFor = (supply: bigint) => supply + supply / 100n;

export function potContract(net: Net): string {
  if (net.network.pot) return net.network.pot;
  throw new Error('The pot contract is only on testnet. It has not been audited.');
}

/** Testnet is wiped a few times a year, and the contract with it. */
export async function isWiped(net: Net): Promise<boolean> {
  const instance = new Contract(potContract(net)).getFootprint();
  return (await net.ask((server) => server.getLedgerEntries(instance))).entries.length === 0;
}

/** Puts a new pot contract on the network. */
export async function deployPot(net: Net, payer: Party, wasm: Uint8Array) {
  const deployed = await deploy(net, payer, wasm, val.address(xlmContract(net)));
  net.network.pot = deployed.contract;
  return deployed;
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

/** One question to a server has room for this many entries of the ledger. */
const ENTRIES_AT_ONCE = 200;
/** A few at a time keep the server happy. */
const CALLS_AT_ONCE = 20;

/** All pots a token has had, oldest first. Anybody can open some, so there may be many. */
export async function readPots(net: Net, token: Asset): Promise<Pot[]> {
  const contract = potContract(net);
  const about = val.address(contractOf(net, token));
  const count = Number(await net.read(contract, 'count', about));
  const numbers = Array.from({ length: count }, (_, number) => number);
  const found = new Map<number, StoredPot>();
  for (let first = 0; first < count; first += ENTRIES_AT_ONCE) {
    const keys = numbers
      .slice(first, first + ENTRIES_AT_ONCE)
      .map((number) => potKey(contract, about, number));
    const { entries } = await net.ask((server) => server.getLedgerEntries(...keys));
    for (const { val: entry } of entries) {
      if (entry.type !== 'contractData') continue;
      found.set(scValToNative(entry.value.key)[2], scValToNative(entry.value.val));
    }
  }
  // The network puts away what nobody has used for half a year. A call brings it back.
  const away = numbers.filter((number) => !found.has(number));
  while (away.length > 0) {
    const calls = away.splice(0, CALLS_AT_ONCE).map(async (number) => {
      const stored = await net.read(contract, 'pot', about, val.u32(number));
      found.set(number, stored as StoredPot);
    });
    await Promise.all(calls);
  }
  return numbers.map((number) => potFrom(found.get(number)!));
}

/** Where the contract keeps a pot. */
function potKey(contract: string, about: xdr.ScVal, number: number): xdr.LedgerKey {
  return xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Address(contract).toScAddress(),
      key: val.variant('Pot', about, val.u32(number)),
      durability: xdr.ContractDataDurability.persistent,
    }),
  );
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
