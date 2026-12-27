/**
 * Many tokens at once, for whoever sells them, shows them or holds them. What is true of each is
 * written down in a few plain words, and the next look says what has changed since.
 */

import { fromUnits, pretty, toUnits } from './amount.ts';
import type { Decision, Rule } from './decide.ts';
import { type Way, inWords } from './find.ts';
import { type Report, toJson } from './report.ts';
import { shorten } from './shorten.ts';
import { issuerOf, parseToken } from './token.ts';

/** What `decideAbout` says about one of them. */
export type Looked = Decision & { report: Report };

/**
 * What was true of a token when somebody looked. It is plain JSON, with amounts as decimal text.
 * Browsers and servers have notes from before 27 December 2026, which say nothing of `amounts`,
 * `asked` and `against`.
 */
export interface Note {
  network: Report['network'];
  /** What its clock said, in Unix time. */
  time: number;
  supply: string;
  /** Every way to make more, in words, under a name that stays the same. */
  ways: Record<string, string>;
  /** How much more each way allows for, under the same names. A key allows for any amount. */
  amounts?: Record<string, string>;
  complete: boolean;
  /** XLM that said at that time that nobody can make more. */
  money: string;
  breaches: number;
  /** How the token has passed the promise of its website, if it has. */
  passed?: string;
  /** What somebody wanted of the money. With more days, the same pot can be too little. */
  asked?: string;
  /** What speaks against it beyond all that, under the name of the rule. */
  against?: Record<string, string>;
}

export interface News {
  words: string;
  /** Whether somebody who relies on the token should look at it now. */
  bad: boolean;
}

/** Code and issuer, the way that explorers, spreadsheets and people write them. */
const TOKEN = /\b([a-zA-Z0-9]{1,12})["']?[ \t]*[:,;|\t -][ \t]*["']?(G[A-Z2-7]{55})\b/g;
/** The first line of a spreadsheet, which names its columns. */
const HEADER = /\b(code|asset|token|issuer)s?\b/i;
const ADDRESS = /[GC][A-Z2-7]{55}/g;

/**
 * All tokens in a text that somebody has pasted, each of them once, as CODE:ISSUER. Lines in which
 * we find none are named: a token that is left out must not look like one that is fine.
 */
export function tokensIn(text: string): { tokens: string[]; unread: string[] } {
  const lines = text.split('\n').flatMap((line) => {
    const words = line.trim();
    return words && !words.startsWith('#') ? [words] : [];
  });
  if (HEADER.test(lines[0] ?? '') && !/[A-Z2-7]{20}/.test(lines[0]!)) lines.shift();
  const tokens = new Set<string>();
  const unread: string[] = [];
  for (const line of lines) {
    const found = [...line.matchAll(TOKEN)].map(([, code, issuer]) => `${code}:${issuer}`);
    try {
      const parsed = found.map(parseToken);
      if (parsed.length === 0) unread.push(line);
      for (const token of parsed) tokens.add(`${token.getCode()}:${issuerOf(token)}`);
    } catch {
      unread.push(line);
    }
  }
  return { tokens: [...tokens], unread };
}

/** The servers are free, and others want to use them too. */
const AT_ONCE = 3;

/**
 * Looks at all of them, a few side by side. `tell` hears of each as soon as it is there. One that
 * cannot be read does not stop the others.
 */
export async function lookAtAll<T>(
  names: string[],
  look: (name: string) => Promise<T>,
  tell: (name: string, answer: T | Error) => void = () => {},
): Promise<Map<string, T | Error>> {
  const answers = new Map<string, T | Error>();
  const waiting = [...names];
  const one = async () => {
    for (let name = waiting.shift(); name !== undefined; name = waiting.shift()) {
      const answer = await look(name).catch((error: Error) => error);
      answers.set(name, answer);
      tell(name, answer);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, one));
  return new Map(names.map((name) => [name, answers.get(name)!]));
}

/** What needs a look comes first: what can grow, what is in doubt, and what nobody could read. */
const RANKS = ['grows', 'doubtful', 'unread', 'fine'] as const;

export function rankOf(answer: Looked | Error): (typeof RANKS)[number] {
  if (answer instanceof Error) return 'unread';
  if (answer.yes) return 'fine';
  return answer.report.ways.length > 0 ? 'grows' : 'doubtful';
}

export const byRank = <T extends Looked | Error>(answers: Map<string, T>): [string, T][] =>
  [...answers].sort(([, a], [, b]) => RANKS.indexOf(rankOf(a)) - RANKS.indexOf(rankOf(b)));

/** All answers in a sentence. It says nothing good as long as one of them is missing. */
export function inShort(answers: Map<string, Looked | Error>): string {
  const all = answers.size;
  const ranks = [...answers.values()].map(rankOf);
  const [growing, doubtful, unread] = RANKS.map(
    (rank) => ranks.filter((one) => one === rank).length,
  );
  if (growing) return `${growing} of ${all} can still grow`;
  if (doubtful) return `Look twice at ${doubtful} of ${all}`;
  if (unread) return `We could not look at ${unread} of ${all}`;
  return all === 1 ? 'We found no key' : 'We found no key to any of them';
}

/** A list has little room, and the page of the token has the whole address. */
const briefly = (way: Way) => inWords(way).replace(ADDRESS, (address) => shorten(address));

/** More ways than this do not help anybody who reads a list. */
const FEW = 2;

/** Why the answer is yes or no. It names the ways, since nobody opens every page of a long list. */
export function reasonOf({ yes, rules, report: { ways } }: Looked): string {
  const more = ways.length - FEW;
  const named = [
    ...ways.slice(0, FEW).map(briefly),
    ...(more > 0 ? [more === 1 ? 'there is one more way' : `there are ${more} more ways`] : []),
  ];
  const all = rules
    .filter(({ ok }) => ok === yes)
    .flatMap(({ rule, why }) => (rule === 'final' && ways.length > 0 ? named : [why]));
  return all.map((words) => `${words[0]!.toUpperCase()}${words.slice(1)}.`).join(' ');
}

export function noteOf({ rules, asked, report }: Looked): Note {
  const { network, time, supply, ways, complete, backing, breaches } = report;
  const passed = rules.find(({ rule }) => rule === 'promise')?.why;
  const others = rules.filter(({ rule, ok }) => !ok && !NOTED.includes(rule));
  return {
    network,
    time,
    supply: fromUnits(supply),
    ways: Object.fromEntries(ways.map((way) => [nameOf(way), briefly(way)])),
    amounts: Object.fromEntries(
      ways.flatMap((way) => ('amount' in way ? [[nameOf(way), fromUnits(way.amount)]] : [])),
    ),
    complete,
    money: fromUnits(backing.issuer + backing.others),
    breaches,
    ...(passed && { passed }),
    asked: inOneLine(asked),
    against: Object.fromEntries(others.map(({ rule, why }) => [rule, why])),
  };
}

/** A note has a place of its own for what these say. */
const NOTED: Rule['rule'][] = ['final', 'complete', 'promise'];

const inOneLine = ({ days, xlm, sameName }: Decision['asked']) =>
  [
    `${days} days`,
    xlm === undefined ? 'more XLM than wait for sellers' : `${fromUnits(xlm)} XLM`,
    ...(sameName ? ['whatever its name'] : []),
  ].join(', ');

/** An offer that has sold some is still the same offer. */
function nameOf(way: Way): string {
  switch (way.way) {
    case 'offer':
      return `offer ${way.id}`;
    case 'allowance':
      return `allowance ${way.spender}`;
    case 'admin':
      return `admin ${way.who}`;
    default:
      return way.way;
  }
}

/** What has changed between two looks at a token, with what matters most at the top. */
export function newsSince(before: Note, now: Note): News[] {
  // The same address can have a token on both networks. They have nothing to do with each other.
  if (before.network !== now.network) {
    const words = `This is about ${now.network} now. The last look was at ${before.network}, so nothing can be compared`;
    return [{ words, bad: true }];
  }
  const bad: string[] = [];
  const good: string[] = [];
  const gone = Object.keys(before.ways).filter((name) => !(name in now.ways));
  for (const [name, words] of Object.entries(now.ways)) {
    // An offer that has sold a part allows for less than before.
    const [then, today] = [before.amounts?.[name], now.amounts?.[name]];
    const grown = then !== undefined && today !== undefined && toUnits(today) > toUnits(then);
    if (!(name in before.ways) || grown) bad.push(`More can be made now: ${words}`);
  }
  if (now.breaches > before.breaches) bad.push('Somebody has shown a promise of its issuer false');
  if (now.passed && !before.passed) bad.push(now.passed);

  const more = toUnits(now.supply) - toUnits(before.supply);
  // Whoever has a key makes more whenever they like. That is no news, and was known before.
  const usual = ['sign', 'reopen'].some((name) => name in before.ways);
  if (more > 0n) (usual ? good : bad).push(`There are ${pretty(more)} more`);
  if (more < 0n) good.push(`There are ${pretty(-more)} fewer`);

  const money = toUnits(now.money) - toUnits(before.money);
  const says = 'say that nobody can make more';
  if (money < 0n) bad.push(`${pretty(-money)} XLM less ${says}`);
  if (money > 0n) good.push(`${pretty(money)} XLM more ${says}`);

  if (before.complete && !now.complete) bad.push('We cannot look everywhere any more');
  if (!before.complete && now.complete) good.push('We could look everywhere this time');
  good.push(...gone.map((name) => `This is over: ${before.ways[name]}`));

  // A yes can end without anybody doing anything: every day a pot comes closer to its last one.
  // Whoever asks for something else gets another answer too, but nothing has happened then.
  if (before.against && now.against && before.asked === now.asked) {
    const only = (some: Record<string, string>, others: Record<string, string>) =>
      Object.entries(some).flatMap(([rule, why]) => (rule in others ? [] : [why]));
    bad.push(
      ...only(now.against, before.against).map((why) => `This speaks against it now: ${why}`),
    );
    good.push(...only(before.against, now.against).map((why) => `This is over: ${why}`));
  }
  return [
    ...bad.map((words) => ({ words, bad: true })),
    ...good.map((words) => ({ words, bad: false })),
  ];
}

/** The news of all that somebody has looked at before, and what to compare with the next time. */
export function compare(
  before: Record<string, Note>,
  answers: Map<string, Looked | Error>,
): { news: Map<string, News[]>; notes: Record<string, Note> } {
  const news = new Map<string, News[]>();
  const notes = { ...before };
  for (const [name, answer] of answers) {
    // Whoever cannot be read today is compared with the same note the next time.
    if (answer instanceof Error) continue;
    const now = noteOf(answer);
    if (before[name]) news.set(name, newsSince(before[name], now));
    notes[name] = now;
  }
  return { news, notes };
}

/** The same as data, with the lines in which we found no token. */
export const listToJson = (
  answers: Map<string, Looked | Error>,
  news: Map<string, News[]>,
  unread: string[],
): string =>
  toJson({
    tokens: [...answers].map(([token, answer]) =>
      answer instanceof Error
        ? { token, error: answer.message }
        : { token, ...answer, news: news.get(token) ?? [] },
    ),
    unread,
  });
