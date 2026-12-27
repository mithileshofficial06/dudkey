/** find, decide and pot: they read, and change nothing. */

import type { Asset } from '@stellar/stellar-sdk';
import { pretty, rough, toUnits } from '../amount.ts';
import { called, promiseInWords } from '../census.ts';
import { type Decision, USUAL_DAYS, decideAbout, unsaid } from '../decide.ts';
import { supplyOf } from '../find.ts';
import { lootOf } from '../market.ts';
import { explain, judgeAll, mainFlaw, noMoney } from '../money.ts';
import { readPots } from '../pot.ts';
import { inWords, mayLackMoves, parseHash, readReceipt, roleOf } from '../receipt.ts';
import { type Report, inspect, toJson } from '../report.ts';
import { momentAt } from '../time.ts';
import { parseAddress } from '../token.ts';
import { wholeNumber } from './ask.ts';
import { mainnet, netOf, testnet } from './nets.ts';
import { flags } from './options.ts';
import { day, describe, introduce, listWays, say } from './say.ts';

export async function showWays(token: Asset): Promise<void> {
  const net = await netOf(token);
  const report = await inspect(net, token, flags.spender.map(parseAddress));
  if (flags.json) return say(toJson(report));
  const loot = await lootOf(net, token, report.ledger);
  const code = token.getCode();
  introduce(net, token, report);
  const { supply, limit, promised } = report;
  const most =
    limit !== undefined && limit > supply ? ` There can be ${pretty(limit)} at most.` : '';
  say(`There are ${pretty(supply)} ${code}.${most}`);
  if (promised) say(promiseInWords(promised, report));
  say();
  listWays(report);
  say();
  if (loot === 0n) say('No XLM wait for sellers right now on the markets of the network.');
  else {
    say(`${rough(loot)} XLM wait for sellers right now, on the markets of the network alone.`);
    say('Whoever can make new ones could take most of that.');
  }
  sayMoney(report);
}

/** The money that counts now, and what happened to such money before. */
function sayMoney(report: Report): void {
  const { backing, breaches, pots, ways } = report;
  const { issuer, others, until } = backing;
  say();
  if (issuer > 0n) say(`Its issuer has ${pretty(issuer)} XLM on it that nobody can make more.`);
  if (others > 0n) say(`Others have ${pretty(others)} XLM on it that nobody can make more.`);
  if (until) say(`All of that stays until ${day(until)}. Whoever shows a way first takes it.`);
  else if (ways.length === 0) {
    const main = mainFlaw(judgeAll(report));
    say(`${main ? explain(main, report) : noMoney(report)}.`);
  }
  if (breaches > 0) say(`Somebody has shown ${times(breaches)} that the issuer was wrong.`);
  if (pots.length > 0) say('All pots of the token: npm run dudkey pot CODE:ISSUER');
}

const times = (number: number) => (number === 1 ? 'once' : `${number} times`);

/** Yes or no. A script sees the answer in how this ends: 0 is yes, 2 is no. */
export async function decideToken(token: Asset): Promise<void> {
  const { pot, days = String(USUAL_DAYS), most } = flags;
  const demand = {
    days: wholeNumber(days),
    ...(pot !== undefined && { xlm: toUnits(pot) }),
    ...(most !== undefined && { most: toUnits(most.replaceAll(',', '')) }),
    sameName: flags['same-name'],
  };
  const net = await netOf(token);
  const spenders = flags.spender.map(parseAddress);
  const decision = await decideAbout(net, token, demand, spenders);
  const { yes, rules, report } = decision;
  process.exitCode = yes ? 0 : 2;
  if (flags.json) return say(toJson(decision));
  introduce(net, token, report);
  sayAsked(decision, token.getCode());
  for (const { ok, why } of rules) say(`  ${ok ? 'yes' : 'no '}  ${why}.`);
  const rest = unsaid(decision);
  if (rest.length > 0) say();
  for (const why of rest) say(`       ${why}.`);
  say(`\n${yes ? 'Yes' : 'No'}. This is about how many there are, not about what they are worth.`);
}

/** The same token can be good for a week and not for a month, so the answer repeats the question. */
function sayAsked({ asked: { days, most, xlm }, version }: Decision, code: string): void {
  const money =
    xlm === undefined ? 'more XLM in pots than wait for sellers' : `${pretty(xlm)} XLM in pots`;
  const time = days === 1 ? 'for a day' : `for ${days} days`;
  say(`Asked for: ${xlm === 0n ? 'no money' : `${money}, ${time}`},`);
  say(`on a promise of at most ${rough(most)} ${code}. Rules ${version}.\n`);
}

/** Who got how much from whom in one transaction. */
export async function showReceipt(text: string): Promise<void> {
  const net = flags.mainnet ? mainnet : testnet;
  const receipt = await readReceipt(net, parseHash(text));
  if (flags.json) return say(JSON.stringify(receipt, undefined, 2));
  const { title, words } = inWords(receipt);
  say(`${title}\n${words}\n`);
  const who = (address?: string) => {
    const role = address && roleOf(receipt, address);
    return `${role ? `${role}, ` : ''}${address ?? 'nobody'}`;
  };
  for (const { amount, asset, from, to } of receipt.moves) {
    say(`  ${pretty(toUnits(amount))} ${called(asset)}`);
    say(`    from ${who(from)}\n    to   ${who(to)}`);
  }
  if (mayLackMoves(receipt)) say('  More may have moved that we do not read.');
  const { fee, ledger, time, transaction } = receipt;
  say(`\nThe fee is not in here. It was ${fee.xlm} XLM.`);
  say(`${momentAt(Date.parse(time) / 1000)}, ledger ${ledger} of ${net.network.name}:`);
  say(net.link('tx', transaction));
}

export async function showPots(token: Asset): Promise<void> {
  const [pots, supply, { time }] = await Promise.all([
    readPots(testnet, token),
    supplyOf(testnet, token),
    testnet.now(),
  ]);
  if (pots.length === 0) say(`${token.getCode()} has no pot.`);
  pots.forEach((pot, number) => describe(pot, number, token, supply, time));
}
