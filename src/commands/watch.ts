/** watch: a whole list of tokens, and what has changed since the last time. */

import { readFile, writeFile } from 'node:fs/promises';
import { toUnits } from '../amount.ts';
import { USUAL_DAYS, decideAbout } from '../decide.ts';
import { parseAddress, parseToken } from '../token.ts';
import {
  type News,
  type Note,
  byRank,
  compare,
  inShort,
  listToJson,
  lookAtAll,
  rankOf,
  reasonOf,
  tokensIn,
} from '../watch.ts';
import { wholeNumber } from './ask.ts';
import { netOf } from './nets.ts';
import { flags } from './options.ts';
import { say } from './say.ts';

/**
 * Ends with 2 if something has happened that somebody should see, so that a server can send a mail.
 * If all is as it was, it ends with 1 if there was one that we could not read.
 */
export async function watchTokens(file: string): Promise<void> {
  if (!file) throw new Error('Which list? Name a file with one CODE:ISSUER in each line.');
  const { tokens, unread } = tokensIn(await readFile(file, 'utf8'));
  if (tokens.length === 0) throw new Error(`There is no token in ${file}.`);
  const memory = `${file}.seen.json`;
  const before = await lastTime(memory);

  // Mainnet has no pots yet, so nobody is asked for money unless somebody names a sum.
  const { pot = '0', days = String(USUAL_DAYS) } = flags;
  const demand = { days: wholeNumber(days), xlm: toUnits(pot), sameName: flags['same-name'] };
  const spenders = flags.spender.map(parseAddress);
  const answers = await lookAtAll(tokens, async (name) => {
    const token = parseToken(name);
    return decideAbout(await netOf(token), token, demand, spenders);
  });
  const { news, notes } = compare(before, answers);
  await writeFile(memory, `${JSON.stringify(notes, null, 2)}\n`);

  const alarm = [...news.values()].flat().some(({ bad }) => bad);
  const missing = unread.length > 0 || [...answers.values()].some((one) => one instanceof Error);
  process.exitCode = alarm ? 2 : missing ? 1 : 0;
  if (flags.json) return say(listToJson(answers, news, unread));

  sayNews(news);
  say(`${inShort(answers)}.\n`);
  for (const [name, answer] of byRank(answers)) {
    const mark = { grows: 'no', doubtful: 'no', unread: '?', fine: 'yes' }[rankOf(answer)];
    const why = answer instanceof Error ? `${answer.message}.` : reasonOf(answer);
    say(`  ${mark.padEnd(4)} ${codeOf(name).padEnd(12)}  ${why}`);
  }
  for (const line of unread) say(`  ?    We found no token in this line: ${line}`);
  say(`\nWhat we saw is in ${memory}. The next look compares with it.`);
}

const codeOf = (name: string) => name.split(':')[0]!;

async function lastTime(memory: string): Promise<Record<string, Note>> {
  try {
    return JSON.parse(await readFile(memory, 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw new Error(`We cannot read ${memory}, and without it nothing can be compared.`, {
      cause: error,
    });
  }
}

/** Whoever gets this as a mail wants to see it first. */
function sayNews(news: Map<string, News[]>): void {
  if (news.size === 0) return;
  const lines = [...news].flatMap(([name, all]) => all.map((one) => ({ name, ...one })));
  if (lines.length === 0) return say('Nothing has changed since the last look.\n');
  say('Since the last look:');
  for (const { name, words, bad } of lines) say(`  ${bad ? '!' : ' '}  ${codeOf(name)}: ${words}.`);
  say();
}
