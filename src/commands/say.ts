/** What several commands have to say, in the same words. */

import type { Asset } from '@stellar/stellar-sdk';
import { pretty, rough } from '../amount.ts';
import { called, takenFor } from '../census.ts';
import { type Findings, inWords } from '../find.ts';
import { flawOf } from '../money.ts';
import type { Net } from '../network.ts';
import { type Pot, mostFor, stands } from '../pot.ts';
import type { Report } from '../report.ts';
import { issuerOf } from '../token.ts';

export const say = (line = '') => console.log(line);
export const day = (time: number) => new Date(time * 1000).toISOString().slice(0, 10);
export const minute = (time: number) =>
  `${new Date(time * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC`;

/** Which token, where and when. And whether that is the one that somebody has in mind. */
export function introduce(net: Net, token: Asset, { ledger, time, namesake }: Report): void {
  const code = token.getCode();
  say(`${code} on ${net.network.name}, ledger ${ledger.toLocaleString('en')}, ${minute(time)}`);
  say(`${net.link('asset', `${code}-${issuerOf(token)}`)}\n`);
  const other = takenFor(`${code}:${issuerOf(token)}`, namesake);
  if (other) say(`This is not the ${other}. Anybody can use a name again.\n`);
}

export function listWays({ ways, complete, allowancesSince }: Findings): void {
  if (ways.length === 0) say(`No way to make more was found${complete ? '' : ' so far'}.`);
  else say(ways.length === 1 ? 'One way to make more:' : `${ways.length} ways to make more:`);
  for (const way of ways) {
    say(`  ${inWords(way)}`);
    if (way.way !== 'sign') continue;
    for (const { key, kind, weight } of way.signers) {
      say(`    ${key}, weight ${weight}${kind === 'key' ? '' : `, ${kind}`}`);
    }
  }
  if (complete) return;
  say(
    `\nAllowances older than ledger ${allowancesSince.toLocaleString('en')} do not show up here,`,
  );
  say('so one may still be alive. If you know who may have one, add --spender ADDRESS.');
}

/** How much a pot has to be worth, for whoever is about to fill one. */
export function warnOfLoot(loot: bigint): void {
  if (loot === 0n) return;
  say(`Whoever made more could sell it for up to ${rough(loot)} XLM right now, on the markets of`);
  say('the network alone. Nobody has a reason to show how for a pot that holds less.\n');
}

export function describe(
  pot: Pot,
  number: number,
  token: Asset,
  supply: bigint,
  now: number,
): void {
  const { funder, issuer, most, xlm, ends, state, refundTo, broken } = pot;
  const code = called(token);
  const word = state !== 'open' ? state : stands(pot, now) ? 'stands' : 'can go back';
  say(`Pot ${number}: ${pretty(xlm)} XLM, ${word}`);
  say(`  promises     never more than ${pretty(most)} ${code}`);
  say(`  promised by  ${funder === issuer ? 'the issuer itself' : `${funder}, not the issuer`}`);
  if (broken) say(`  taken by     ${broken.finder} on ${day(broken.at)}, proof: ${broken.how}`);
  else if (state === 'refunded') say(`  went back    to ${refundTo}`);
  else {
    say(`  goes back    to ${refundTo}, not before ${minute(ends)}`);
    if (!stands(pot, now)) say('  until then   whoever makes one more can still take it');
    else if (flawOf(pot, supply, now)) say(`  but          there are ${pretty(supply)} already`);
    else if (most > mostFor(supply)) {
      say(`  but          that leaves room for ${pretty(most - supply)} more than there are`);
    }
  }
}
