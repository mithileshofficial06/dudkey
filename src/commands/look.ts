/** find, check and pot: they read, and change nothing. */

import type { Asset } from '@stellar/stellar-sdk';
import { fromUnits, pretty, toUnits, whole } from '../amount.ts';
import { promiseInWords } from '../census.ts';
import { decide } from '../decide.ts';
import { supplyOf } from '../find.ts';
import { lootOf } from '../market.ts';
import { readPots } from '../pot.ts';
import { type Report, inspect, toJson } from '../report.ts';
import { parseAddress } from '../token.ts';
import { wholeNumber } from './ask.ts';
import { netOf, testnet } from './nets.ts';
import { flags } from './options.ts';
import { day, describe, introduce, listWays, say } from './say.ts';

export async function showWays(token: Asset): Promise<void> {
  const net = await netOf(token);
  const asked = inspect(net, token, flags.spender.map(parseAddress));
  if (flags.json) return say(toJson(await asked));
  const [report, loot] = await Promise.all([asked, lootOf(net, token)]);
  const code = token.getCode();
  introduce(net, token, report);
  say(`There are ${pretty(report.supply)} ${code}.`);
  if (report.promised) say(promiseInWords(report.promised));
  say();
  listWays(report);
  say();
  if (loot === 0n) say('Nobody offers XLM for new ones right now on the markets of the network.');
  else {
    say(`Whoever makes new ones could sell them for about ${whole(loot)} XLM right now,`);
    say('on the markets of the network alone.');
  }
  if (net.network.pot) sayMoney(report);
}

/** The money that counts now, and what happened to such money before. */
function sayMoney({ backing, breaches, pots, ways }: Report): void {
  const { issuer, others, until } = backing;
  say();
  if (issuer > 0n) say(`Its issuer has ${pretty(issuer)} XLM on it that nobody can make more.`);
  if (others > 0n) say(`Others have ${pretty(others)} XLM on it that nobody can make more.`);
  if (until) say(`All of that stays until ${day(until)}. The first who can make one takes it.`);
  else if (ways.length === 0) say('Nobody has money on it.');
  if (breaches > 0) say(`Somebody has shown ${times(breaches)} that the issuer was wrong.`);
  if (pots.length > 0) say('All pots of the token: npm run dudkey pot CODE:ISSUER');
}

const times = (number: number) => (number === 1 ? 'once' : `${number} times`);

/** Yes or no. A script sees the answer in how this ends: 0 is yes, 2 is no. */
export async function checkToken(token: Asset): Promise<void> {
  const { pot, days = '30', most } = flags;
  const demand = {
    days: wholeNumber(days),
    ...(pot !== undefined && { xlm: toUnits(pot) }),
    ...(most !== undefined && { most: toUnits(most.replaceAll(',', '')) }),
    sameName: flags['same-name'],
  };
  const net = await netOf(token);
  const [report, loot] = await Promise.all([
    inspect(net, token, flags.spender.map(parseAddress)),
    pot === undefined ? lootOf(net, token) : undefined,
  ]);
  const { yes, rules } = decide(report, { ...demand, ...(loot !== undefined && { loot }) });
  process.exitCode = yes ? 0 : 2;
  if (flags.json) {
    const known = loot === undefined ? {} : { loot: fromUnits(loot) };
    const answer = { yes, rules, ...known, report: JSON.parse(toJson(report)) };
    return say(JSON.stringify(answer, null, 2));
  }
  introduce(net, token, report);
  for (const { ok, why } of rules) say(`  ${ok ? 'yes' : 'no '}  ${why}.`);
  say(`\n${yes ? 'Yes' : 'No'}. This is about how many there are, not about what they are worth.`);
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
