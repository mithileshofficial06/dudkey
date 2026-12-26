/**
 * For which sales does a proof count? Only for those that rely on the pot that it was shown to, and
 * whose time was not over by then. This tries it on testnet with one proof and four sales, reads
 * the receipts, and keeps the answer in evidence/deadlines.json. It takes eight minutes.
 *
 *     node scripts/deadlines.ts
 */

import { writeFile } from 'node:fs/promises';
import { Keypair } from '@stellar/stellar-sdk';
import { toUnits } from '../src/amount.ts';
import { type Answer, Net, type Party, TESTNET, own, sleep } from '../src/network.ts';
import { DAY } from '../src/plan.ts';
import { claimPot, openPot } from '../src/pot.ts';
import { readReceipt } from '../src/receipt.ts';
import { SUPPLY, crowd, furnish, lockByTheBook, must } from '../src/rooms.ts';
import { buyUnits, offerUnits, readSale, settleSale } from '../src/warranty.ts';

const LOT = { units: toUnits('10000'), price: toUnits('50'), kept: toUnits('40') };
/** The pot that each sale relies on, for how many minutes, and who has to get the 40 XLM. */
const PLAN = [
  { pot: 0, minutes: 2, to: 'seller' },
  { pot: 0, minutes: 9, to: 'buyer' },
  { pot: 0, minutes: 12, to: 'buyer' },
  { pot: 1, minutes: 6, to: 'seller' },
] as const;

const net = new Net(TESTNET);
const say = (what: string, { hash }: Answer) => console.log(`${what}  ${net.link('tx', hash!)}`);

// A token that is locked the way most guides say. A partner still has an old allowance.
const payer = own(Keypair.random());
await net.fund(payer.address);
const [first, second, finder, ...buyers] = (await crowd(net, payer, 3 + PLAN.length)) as [
  Party,
  Party,
  Party,
  ...Party[],
];
const room = await furnish(net, payer, 'INTIME');
const { token, holder, partner } = room;
must('the lock', await lockByTheBook(net, room));
console.log(token.toString());

// Two people put money on it, each in a pot of their own.
const ends = (await net.now()).time + 30 * DAY;
const opened: string[] = [];
for (const { address, keys } of [first, second]) {
  const terms = { funder: address, refundTo: address, most: SUPPLY, xlm: LOT.price, ends };
  const answer = must('a pot', await net.call({ address, keys }, openPot(net, token, terms)));
  say(`pot ${opened.length}`, answer);
  opened.push(answer.hash!);
}

const sales = await Promise.all(
  PLAN.map(async ({ pot, minutes, to }, at) => {
    const terms = { ...LOT, seller: holder.publicKey(), pot, time: minutes * 60 };
    const offered = must('an offer', await net.call(own(holder), offerUnits(net, token, terms)));
    const number = Number(offered.value);
    const buyer = buyers[at]!;
    const paid = await net.call(buyer, buyUnits(net, number, buyer.address, SUPPLY));
    say(`sale ${number}, ${minutes} minutes, pot ${pot}`, must('a purchase', paid));
    const { until } = (await readSale(net, number))!;
    const receipts = { offered: offered.hash!, bought: paid.hash! };
    return { number, pot, minutes, to, buyer, until, ...receipts };
  }),
);

/** Waits until the ledger says that this time has come. Its clock counts, and not ours. */
async function comes(time: number): Promise<void> {
  while ((await net.now()).time < time) await sleep(3000);
}

// The time of the first sale is over, but nobody has settled it yet when the proof comes.
await comes(sales[0]!.until);
const proof = { by: 'allowance', spender: partner.publicKey(), to: holder.publicKey() } as const;
const claim = claimPot(net, token, 0, finder.address, proof);
const shown = must('the proof', await net.call(payer, claim, [own(partner)]));
say('proof to pot 0', shown);

const ended = [];
for (const { buyer, until, to, ...sale } of sales) {
  // The other pot has heard nothing. Its sale has to wait until its own time is over.
  if (sale.pot !== 0) {
    const early = await net.call(payer, settleSale(net, sale.number));
    if (!/contract 209/.test(early.said)) throw new Error(`sale ${sale.number}: ${early.said}`);
    await comes(until);
  }
  const settled = must('the end', await net.call(payer, settleSale(net, sale.number)));
  say(`sale ${sale.number} is over`, settled);
  // Who got the money is what the network has booked, and not what we expect.
  const { moves } = await readReceipt(net, settled.hash!);
  const paid = moves.find((move) => move.asset === 'XLM' && move.to !== undefined);
  const got = paid?.to === buyer.address ? 'buyer' : 'seller';
  if (got !== to || paid?.amount !== '40') throw new Error(`sale ${sale.number}: ${got} was paid`);
  ended.push({ ...sale, until: new Date(until * 1000).toISOString(), settled: settled.hash!, got });
}

const record = {
  network: TESTNET.name,
  ranAt: new Date().toISOString(),
  token: token.toString(),
  opened,
  proof: shown.hash!,
  sales: ended,
};
const file = new URL('../evidence/deadlines.json', import.meta.url);
await writeFile(file, `${JSON.stringify(record, null, 2)}\n`);
console.log('\nAll four ended the way the contract says: evidence/deadlines.json');
