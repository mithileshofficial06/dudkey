/** sell, buy and settle: a sale with a warranty, from both sides. */

import type { Asset } from '@stellar/stellar-sdk';
import { fromUnits, pretty, toUnits } from '../amount.ts';
import type { Answer } from '../network.ts';
import { DAY } from '../plan.ts';
import { mostFor } from '../pot.ts';
import { inspect } from '../report.ts';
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
import { passerBy, somebody, something, sure, want, whoPays, wholeNumber } from './ask.ts';
import { testnet } from './nets.ts';
import { flags } from './options.ts';
import { day, describe, listWays, minute, say } from './say.ts';

/** Sells some of a locked token. A part of the price stays back, in case it is not locked. */
export async function sellSome(token: Asset): Promise<void> {
  const code = token.getCode();
  const report = await inspect(testnet, token, flags.spender.map(parseAddress));
  const { ways, pots, supply, time } = report;
  listWays(report);
  if (ways.length > 0) throw new Error('\nWhoever can use that would take what stays back.');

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
  const pot = potFor(pots, supply, time, days * DAY);
  if (pot === undefined) {
    throw new Error(`No pot of ${code} stays for so long. With "back" anybody can open one.`);
  }

  say(`\nYou sell ${pretty(units)} ${code} for ${pretty(price)} XLM. The buyer gets them at once.`);
  say(`${pretty(kept)} XLM of the price stay with a contract for ${days} days from then on.`);
  say(`If somebody shows in that time that more ${code} can be made, the buyer gets them back.`);
  say(`If nobody does, they are yours. The proof has to be made at pot ${pot}, which ends on`);
  say(`${day(pots[pot]!.ends)}. So nobody can buy after ${day(pots[pot]!.ends - days * DAY)}.\n`);
  await sure(code);
  const terms = { units, price, kept, time: days * DAY };
  const offer = offerUnits(testnet, token, { seller: seller.address, pot, ...terms });
  const { value, hash } = must(await testnet.call(seller, offer));
  say(`Sale ${value}: ${testnet.link('tx', hash!)}\n`);
  say(`To buy it                            npm run dudkey buy ${value}`);
  say(`To take it back, while nobody has    npm run dudkey settle ${value}`);
}

/** Pays for what somebody sells, once we have looked at the token and at the pot behind it. */
export async function buySome(number: number): Promise<void> {
  const { sale, token } = await saleWith(number);
  if (sale.buyer) throw new Error('Somebody has bought it already.');
  const code = token.getCode();
  const report = await inspect(testnet, token, flags.spender.map(parseAddress));
  const { ways, pots, supply, time } = report;
  const pot = pots[sale.pot]!;
  say(`${code}:${issuerOf(token)}\n`);
  listWays(report);
  if (ways.length > 0) throw new Error('\nMore of it can still be made. Nothing was paid.');
  say();
  describe(pot, sale.pot, token, supply, time);
  const most = flags.most ? toUnits(flags.most.replaceAll(',', '')) : mostFor(supply);
  if (pot.most > most) {
    const why = `It allows for ${pretty(pot.most)} ${code}, and we count ${pretty(supply)}`;
    throw new Error(`\n${why}. If you know why, add --most ${fromUnits(pot.most)}`);
  }

  say();
  const buyer = await whoPays('Secret key of the account that buys');
  say(`You pay ${pretty(sale.price)} XLM and get ${pretty(sale.units)} ${code} at once.`);
  say(`${pretty(sale.kept)} XLM of that stay with a contract until ${minute(time + sale.time)}.`);
  say(`If somebody shows before then that more ${code} can be made, you get them back.`);
  say('If nobody does, they go to the seller.\n');
  await sure(code);
  const buy = buyUnits(testnet, number, buyer.address, most);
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
