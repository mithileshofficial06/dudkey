/**
 * Who got how much for one token, added up from receipts. Nothing in here is written down by hand,
 * so what a page tells about the recorded run cannot differ from what the network has booked.
 */

import { toUnits } from './amount.ts';
import type { Proof } from './pot.ts';
import type { Receipt } from './receipt.ts';

/** Some of the token that somebody has bought with a warranty. All amounts are in units. */
export interface Bought {
  sale: number;
  units: bigint;
  price: bigint;
  /** What the seller had at once. */
  atOnce: bigint;
  /** What has stayed back until the warranty was over. */
  kept: bigint;
  /** Whether that went to the seller. If not, the buyer has it back. */
  held: boolean;
  /** The transactions. */
  bought: string;
  settled: string;
}

export interface Payout {
  /** CODE:ISSUER. */
  token: string;
  sales: Bought[];
  /** The pot that the warranties relied on. */
  pot: {
    number: number;
    xlm: bigint;
    opened: string;
    /** Missing if nobody has won it. */
    won?: { by: Proof['by']; transaction: string; time: string };
  };
}

/** `code` is the name of a token that these receipts are about. */
export function payoutOf(receipts: Receipt[], code: string): Payout {
  const about = receipts.filter(({ ok, token }) => ok && token?.startsWith(`${code}:`));
  const calls = (call: string) => about.filter(({ contract }) => contract?.call === call);
  const sales = calls('buy').map((bought) => sold(bought, calls('settle')));
  const number = calls('offer')[0]?.pot;
  const opened = calls('open').find(({ pot }) => pot === number);
  if (sales.length === 0 || number === undefined || !opened) {
    throw new Error(`These receipts do not say who bought ${code}`);
  }
  const won = calls('claim').find(({ pot }) => pot === number);
  return {
    token: opened.token!,
    sales: sales.sort((a, b) => a.sale - b.sale),
    pot: {
      number,
      xlm: xlmTo(opened, opened.contract!.address),
      opened: opened.transaction,
      ...(won && { won: { by: won.proof!, transaction: won.transaction, time: won.time } }),
    },
  };
}

function sold(bought: Receipt, settled: Receipt[]): Bought {
  const end = settled.find(({ sale }) => sale === bought.sale);
  if (end?.held === undefined) throw new Error(`Nobody knows how sale ${bought.sale} ended`);
  const contract = bought.contract!.address;
  const kept = xlmTo(bought, contract);
  const price = total(bought.moves.filter(({ asset }) => asset === 'XLM'));
  return {
    sale: bought.sale!,
    units: total(bought.moves.filter(({ asset }) => asset === bought.token)),
    price,
    atOnce: price - kept,
    kept,
    held: end.held,
    bought: bought.transaction,
    settled: end.transaction,
  };
}

const total = (moves: Receipt['moves']) =>
  moves.reduce((sum, { amount }) => sum + toUnits(amount), 0n);

const xlmTo = ({ moves }: Receipt, address: string) =>
  total(moves.filter(({ asset, to }) => asset === 'XLM' && to === address));
