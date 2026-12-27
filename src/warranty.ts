/**
 * The warranty: sells units of a locked token and keeps a part of the price back for a while.
 * If somebody breaks the pot behind it in that time, the buyer gets that part. The contract
 * is in contracts/warranty.
 */

import type { Asset, xdr } from '@stellar/stellar-sdk';
import { type Answer, type Net, type Party, deploy, invoke, val, xlmContract } from './network.ts';
import { judgeAll } from './money.ts';
import { DAY } from './plan.ts';
import { type Pot, potContract } from './pot.ts';
import { contractOf } from './token.ts';

export interface Terms {
  /** How many units of the token are for sale. */
  units: bigint;
  /** For all of them, in units of XLM. */
  price: bigint;
  /** The part of the price that stays with the contract at first. */
  kept: bigint;
  /** For how many seconds it stays. */
  time: number;
}

export interface Sale extends Terms {
  seller: string;
  /** The token's contract. */
  token: string;
  /** The number of the pot that the warranty relies on. */
  pot: number;
  buyer?: string | undefined;
  /** Unix time. A proof before then pays the buyer. Zero, as long as there is none. */
  until: number;
}

export function warrantyContract({ network }: Net): string {
  if (network.warranty) return network.warranty;
  throw new Error('The warranty is only on testnet. It has not been audited');
}

/** Puts a new one on the network, for the pot contract that is there. */
export async function deployWarranty(net: Net, payer: Party, wasm: Uint8Array) {
  const [pots, xlm] = [potContract(net), xlmContract(net)].map(val.address);
  const deployed = await deploy(net, payer, wasm, pots!, xlm!);
  net.network.warranty = deployed.contract;
  return deployed;
}

/** The buyers rely on the pot with the number `pot`. Returns the number of the sale. */
export function offerUnits(
  net: Net,
  token: Asset,
  { seller, pot, units, price, kept, time }: Pick<Sale, 'seller' | 'pot'> & Terms,
): xdr.Operation {
  return invoke(
    warrantyContract(net),
    'offer',
    val.address(seller),
    val.address(contractOf(net, token)),
    val.u32(pot),
    // The contract wants them in the order of the alphabet.
    val.struct({
      kept: val.i128(kept),
      price: val.i128(price),
      time: val.u64(time),
      units: val.i128(units),
    }),
  );
}

/** `most` is how many units there are, as far as the buyer knows. */
export const buyUnits = (net: Net, sale: number, buyer: string, most: bigint): xdr.Operation =>
  invoke(warrantyContract(net), 'buy', val.u32(sale), val.address(buyer), val.i128(most));

/** Pays out what was kept, and returns whether the promise held. Anybody may ask. */
export const settleSale = (net: Net, sale: number): xdr.Operation =>
  invoke(warrantyContract(net), 'settle', val.u32(sale));

/** Gives the seller the units back, as long as nobody has paid for them. */
export const withdrawUnits = (net: Net, sale: number): xdr.Operation =>
  invoke(warrantyContract(net), 'withdraw', val.u32(sale));

/** Nothing, if there never was such a sale or if it is over. */
export async function readSale(net: Net, number: number): Promise<Sale | undefined> {
  const stored = (await net.read(warrantyContract(net), 'sale', val.u32(number))) as
    | (Omit<Sale, 'until' | 'time' | keyof Terms> & {
        terms: Omit<Terms, 'time'> & { time: bigint };
        until: bigint;
      })
    | null
    | undefined;
  if (!stored) return undefined;
  const { seller, token, pot, buyer, until, terms } = stored;
  const time = Number(terms.time);
  return { seller, token, pot, buyer: buyer ?? undefined, until: Number(until), ...terms, time };
}

const PARTS: [name: string, seconds: number][] = [
  ['day', DAY],
  ['hour', 3600],
  ['minute', 60],
  ['second', 1],
];

/** How long a warranty is, to the second. Nobody may pay for a longer one than they get. */
export function timeInWords(seconds: number): string {
  let left = seconds;
  const words = PARTS.flatMap(([name, length]) => {
    const count = Math.floor(left / length);
    left -= count * length;
    return count === 0 ? [] : `${count} ${name}${count === 1 ? '' : 's'}`;
  });
  return words.join(' ') || 'no time at all';
}

/** What contracts mean by their numbers: those of tokens, then the pot, then the warranty. */
const REFUSALS: Record<string, string> = {
  6: 'This account does not exist on the network yet. It needs some XLM first',
  10: 'This account does not own enough for that',
  13: 'This account has none of that token',
  103: 'The contract of this token obeys somebody other than its issuer',
  104: 'A pot needs some XLM',
  105: 'A pot has to stay for a while',
  106: 'The issuer is locked, so it could never use the money that it gets back',
  107: 'There is no such pot',
  108: 'Somebody has won it already, or it went back',
  109: 'It cannot go back before its time is over',
  110: 'That does not show that more can be made',
  201: 'There must be something to sell, and some of its price has to stay back for a while',
  202: 'There is no such pot',
  203: 'The pot behind it is closed',
  204: 'The pot behind it ends before the warranty would',
  205: 'The promise allows for more than that',
  206: 'The issuer would have to approve this buyer first, and it is locked',
  207: 'There is no such sale, or it is over',
  208: 'Somebody has bought it already',
  209: 'Nobody has bought it yet, or the warranty is not over',
};

/** What the network says about a transaction that it does not even look into. */
const TURNED_AWAY: Record<string, string> = {
  tx_bad_seq: 'The account has sent something else meanwhile. Try it again',
  tx_too_late: 'The network took too long, and nothing was changed. Try it again',
  tx_insufficient_balance: 'The account has not enough XLM for the fee',
  tx_insufficient_fee: 'The network is busy, and nothing was changed. Try it again in a minute',
  'the network is busy': 'The network is busy, and nothing was changed. Try it again in a minute',
  'the transaction was dropped':
    'The network has dropped it, and nothing was changed. Try it again',
};

/** Why a call was refused, in our words if we have some and else in those of the network. */
export const whyNot = ({ said }: Pick<Answer, 'said'>): string =>
  REFUSALS[/\(contract (\d+)\)/.exec(said)?.[1] ?? ''] ?? TURNED_AWAY[said] ?? said;

/**
 * The pot that a warranty of so many seconds can rely on: of all that a buyer would accept, the one
 * with the most money in it, and the older one if two have as much. Without `most`, buyers accept
 * a promise of about as many units as there are.
 */
export function potFor(
  pots: Pot[],
  supply: bigint,
  now: number,
  time: number,
  most?: bigint,
): number | undefined {
  const good = judgeAll({ pots, supply, time: now }, { time, most }).filter(({ flaw }) => !flaw);
  return good.sort((a, b) => Number(b.pot.xlm - a.pot.xlm))[0]?.number;
}
