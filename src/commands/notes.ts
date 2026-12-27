/** notes: what to write next to each token of a list that wallets share (SEP-42). */

import { readFile } from 'node:fs/promises';
import {
  type TokenList,
  addNotes,
  inspectAll,
  isFinal,
  noteOf,
  parseList,
  tokensOn,
} from '../lists.ts';
import type { Net } from '../network.ts';
import type { Report } from '../report.ts';
import { mainnet, testnet } from './nets.ts';
import { flags } from './options.ts';
import { say } from './say.ts';

const HOW = 'A list has an address, such as https://lobstr.co/api/v1/sep/assets/curated.json';

async function textAt(address: string): Promise<string> {
  if (!/^https?:/.test(address)) {
    return readFile(address, 'utf8').catch(() => {
      throw new Error(`There is no file ${address}. ${HOW}`);
    });
  }
  const answer = await fetch(address);
  if (!answer.ok) throw new Error(`${address} says ${answer.status}`);
  return answer.text();
}

/** The standard says "public" for mainnet, and not every list keeps to it. */
const NAMES = new Map<string, Net>([
  ['public', mainnet],
  ['mainnet', mainnet],
  ['testnet', testnet],
]);

/**
 * Where to look for the tokens of a list. One key can have made a token with the same name on both
 * networks, and what is true of the one says nothing about the other.
 */
function netFor({ network }: TokenList): Net {
  const asked = flags.testnet ? testnet : flags.mainnet ? mainnet : undefined;
  if (network === undefined) return asked ?? mainnet;
  const named = NAMES.get(network);
  if (named && asked && named !== asked) {
    const [its, other] = [named, asked].map((net) => net.network.name);
    throw new Error(`This list is about ${its}, so notes from ${other} would be wrong.`);
  }
  const net = named ?? asked;
  if (net) return net;
  throw new Error(`The list says "${network}" for its network. Add --mainnet or --testnet.`);
}

/** Says of each token whether more can be made. With --json it is the same list, with notes. */
export async function writeNotes(address: string): Promise<void> {
  if (!address) throw new Error(HOW);
  const list = parseList(await textAt(address));
  const net = netFor(list);
  const tokens = tokensOn(list);
  // Not among the answers, so that they can go into a file.
  console.error(
    `Looking at ${tokens.length} tokens. That takes about a second and a half for each.`,
  );
  const { reports, failed } = await inspectAll(net, tokens);
  if (failed.size > 0) process.exitCode = 1;
  if (flags.json) {
    const notes = new Map([...reports].map(([name, report]) => [name, noteOf(report)]));
    say(JSON.stringify(addNotes(list, notes), undefined, 2));
  } else {
    const all = [...reports.values()];
    const final = all.filter(isFinal);
    const growing = all.filter(({ ways }) => ways.length > 0);
    const rest = all.filter((one) => !final.includes(one) && !growing.includes(one));
    say(`${list.name}, ${list.assets.length} tokens`);
    tell('More can be made of', growing);
    tell('We found no way to make more of', final);
    tell('We could not look everywhere for', rest);
    const own = list.assets.length - tokens.length;
    if (own > 0)
      say(`\n${own} are contracts of their own, or on it twice. Dudkey does not read those.`);
  }
  for (const [name, why] of failed) console.error(`No answer about ${name}: ${why}`);
}

function tell(words: string, reports: Report[]): void {
  if (reports.length === 0) return;
  say(`\n${words} ${reports.length}:`);
  for (const report of reports) {
    const [code = '', issuer = ''] = report.token.split(':');
    say(`  ${code.padEnd(12)}  ${issuer.slice(0, 4)}...${issuer.slice(-4)}  ${noteOf(report)}`);
  }
}
