/** sell, buy and settle: a sale with a warranty, from both sides. */

import type { Asset } from '@stellar/stellar-sdk';
import { fromUnits, pretty, toUnits } from '../amount.ts';
import { called } from '../census.ts';
import { type Judged, type Need, explain, judgeAll, mainFlaw } from '../money.ts';
import type { Answer, Net } from '../network.ts';
import { DAY } from '../plan.ts';
import { mostFor } from '../pot.ts';
import { type Report, inspect } from '../report.ts';
import { timeInWords } from '../time.ts';
import { issuerOf, parseAddress, parseToken } from '../token.ts';
import {
  type Sale,
  buyUnits,
  offerUnits,
  potFor,
  readSale,
  settleSale,
  whyNot,
  withdrawUnits,
} from '../warranty.ts';
import { accept, passerBy, somebody, something, sure, want, whoPays, wholeNumber } from './ask.ts';
import { testnet } from './nets.ts';
import { flags } from './options.ts';
import { day, describe, listWays, minute, say } from './say.ts';

/** Sells some of a locked token. A part of the price stays back, in case it is not locked. */
export async function sellSome(token: Asset): Promise<void> {
  const code = token.getCode();
  const report = await inspect(testnet, token, flags.spender.map(parseAddress));
  listWays(report);
  if (report.ways.length > 0) {
    throw new Error('\nWhoever can use that would take what stays back.');
  }
  await accept(report);

  say();
  const seller = await somebody('Secret key of the account that sells:');
  const units = await want(flags.amount, `How many ${code} do you sell?`, something);
  const price = await want(flags.price, 'For how much XLM in all?', something);
  const kept = await want(
    flags.keep,
    'How much of that stays back until the warranty is over?',
    (text) => {
      if (something(text) > price) throw new Error('That is more than the price.');
      return toUnits(text);
    },
    fromUnits(price),
  );
  const days = await want(flags.days, 'For how many days?', wholeNumber, '30');
  const need = { time: days * DAY, most: flags.most ? something(flags.most) : undefined };
  const pot = choose(report, need, code);

  say(`\nYou sell ${pretty(units)} ${code} for ${pretty(price)} XLM. The buyer gets them at once.`);
  say(`${pretty(kept)} XLM of the price stay with a contract for ${days} days from then on.`);
  say(`If somebody shows in that time that more ${code} can be made, the buyer gets them back.`);
  const { ends, most } = report.pots[pot]!;
  say(`If nobody does, they are yours. The proof has to be made at pot ${pot}, which ends on`);
  say(`${day(ends)}. So nobody can buy after ${day(ends - need.time)}.\n`);
  await sure(code);
  await stillGood(testnet, token, pot, need);
  const terms = { units, price, kept, time: need.time };
  const offer = offerUnits(testnet, token, { seller: seller.address, pot, ...terms });
  const { value, hash } = must(await testnet.call(seller, offer));
  say(`Sale ${value}: ${testnet.link('tx', hash!)}\n`);
  // Whoever buys has to know that the pot allows for more than one can count, and agree to it.
  const more = most > mostFor(report.supply) ? ` --most ${fromUnits(most)}` : '';
  say(`To buy it                            npm run dudkey${more && ' --'} buy ${value}${more}`);
  say(`To take it back, while nobody has    npm run dudkey settle ${value}`);
}

/** The pot that a warranty relies on. Says why it is not a larger one, if there is one. */
function choose(report: Report, need: Need, code: string): number {
  const judged = judgeAll(report, need);
  const flawed = judged.filter((one): one is Required<Judged> => one.flaw !== undefined);
  const { pots, supply, time } = report;
  const chosen = potFor(pots, supply, time, need.time, need.most);
  if (chosen === undefined) {
    const main = mainFlaw(judged);
    const why = main ? explain(main, report) : `${code} has no pot`;
    throw new Error(`${why}. With "back" anybody can open ${main ? 'another' : 'one'}.`);
  }
  const { xlm } = pots[chosen]!;
  const larger = flawed.filter(({ pot }) => pot.state === 'open' && pot.xlm > xlm);
  if (larger.length > 0) say();
  for (const one of larger) say(`${explain(one, report)}.`);
  if (larger.length > 0) say(`So the warranty relies on pot ${chosen}, with ${pretty(xlm)} XLM.`);
  return chosen;
}

/** Somebody may have thought for an hour before they said yes. */
export async function stillGood(net: Net, token: Asset, number: number, need: Need): Promise<void> {
  const report = await inspect(net, token, flags.spender.map(parseAddress));
  const { flaw, ...one } = judgeAll(report, need)[number]!;
  const open = report.ways.length > 0;
  if (!open && !flaw) return;
  const why = open ? 'Somebody can make more now' : explain({ ...one, flaw: flaw! }, report);
  throw new Error(`Something has changed in the meantime. ${why}. Nothing was paid or sold.`);
}

/** Pays for what somebody sells, once we have looked at the token and at the pot behind it. */
export async function buySome(number: number): Promise<void> {
  const { sale, token } = await saleWith(number);
  if (sale.buyer) throw new Error('Somebody has bought it already.');
  const code = called(token.toString());
  const report = await inspect(testnet, token, flags.spender.map(parseAddress));
  const { ways, pots, supply, time } = report;
  const pot = pots[sale.pot]!;
  say(`${code}:${issuerOf(token)}\n`);
  listWays(report);
  if (ways.length > 0) throw new Error('\nMore of it can still be made. Nothing was paid.');
  say();
  describe(pot, sale.pot, token, supply, time);
  const need = { time: sale.time, most: flags.most ? something(flags.most) : mostFor(supply) };
  const { flaw } = judgeAll(report, need)[sale.pot]!;
  if (flaw) {
    const why = explain({ number: sale.pot, pot, flaw }, report);
    const known =
      flaw === 'above' ? `\nIf that is fine with you, add --most ${fromUnits(pot.most)}` : '';
    throw new Error(`\n${why}. Nothing was paid.${known}`);
  }
  say();
  await accept(report);
  const buyer = await whoPays('Secret key of the account that buys');
  say(`You pay ${pretty(sale.price)} XLM and get ${pretty(sale.units)} ${code} at once.`);
  // It counts from the ledger with the purchase, and nobody knows yet which one that is.
  say(
    `${pretty(sale.kept)} XLM of that stay with a contract for ${timeInWords(sale.time)} from then on.`,
  );
  say(`If somebody shows in that time that more ${code} can be made, you get them back.`);
  say('If nobody does, they go to the seller.\n');
  await sure(code);
  await stillGood(testnet, token, sale.pot, need);
  const buy = buyUnits(testnet, number, buyer.address, need.most);
  say(`Bought: ${testnet.link('tx', must(await testnet.call(buyer, buy)).hash!)}\n`);
  say(`To pay out what stayed back  npm run dudkey settle ${number}`);
}

/** Ends a sale: with the money for whoever it belongs to, or before that with the units. */
export async function settle(number: number): Promise<void> {
  const { sale, token } = await saleWith(number);
  const { seller, buyer, units, kept, until } = sale;
  if (!buyer) {
    say(`Nobody has bought these ${pretty(units)} ${token.getCode()}.`);
    const owner = await somebody('Secret key of the seller, who can take them back:');
    if (owner.address !== seller) throw new Error(`They belong to ${seller}`);
    const { hash } = must(await testnet.call(owner, withdrawUnits(testnet, number)));
    return say(`They are back: ${testnet.link('tx', hash!)}`);
  }
  const answer = await testnet.call(await passerBy(), settleSale(testnet, number));
  if (/contract 209\b/.test(answer.said)) {
    throw new Error(`Nobody has shown the promise false. The warranty ends on ${minute(until)}.`);
  }
  const { value: held, hash } = must(answer);
  const [what, who, to] = held ? ['held', 'seller', seller] : ['was broken', 'buyer', buyer];
  say(`The promise ${what}, so the ${who} gets the ${pretty(kept)} XLM that stayed back.`);
  say(`  ${who.padEnd(12)}${to}`);
  say(`  ${'paid'.padEnd(12)}${testnet.link('tx', hash!)}`);
}

/** A sale that is not over, and the token that it is about. */
async function saleWith(number: number): Promise<{ sale: Sale; token: Asset }> {
  const sale = await readSale(testnet, number);
  if (!sale) throw new Error(`There is no sale ${number}, or it is over.`);
  // Only classic tokens have pots, and their contracts are part of the network. So this is true.
  return { sale, token: parseToken(String(await testnet.read(sale.token, 'name'))) };
}

function must(answer: Answer): Answer {
  if (!answer.ok) throw new Error(whyNot(answer));
  return answer;
}
