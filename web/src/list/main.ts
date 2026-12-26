/**
 * A whole list of tokens, for whoever sells them, shows them or holds them. The list stays in this
 * browser together with what we saw, so that the next visit can say what has changed.
 */

import { momentAt } from '../../../src/census.ts';
import { USUAL_DAYS, decideAbout } from '../../../src/decide.ts';
import { parseToken } from '../../../src/token.ts';
import {
  type Looked,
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
} from '../../../src/watch.ts';
import { netOf } from '../nets.ts';
import { $, away, copied, el, hold } from '../parts.ts';
import { REPO, listAt, tokenAt } from '../places.ts';
import { paint, say, show } from '../token/photo.ts';
import { row } from '../token/register.ts';

/** The servers of the network are free for all. Whoever has more can take the command line. */
const AT_MOST = 100;
/** Four that many people hold, each with another answer. */
const EXAMPLE = [
  'AQUA:GBNZILSTVQZ4R7IKQDGHYGY2QXL5QOFJYQMXPKWRRM5PAV7Y4M67AQUA',
  'BLND:GDJEHTBE6ZHUXSWFI642DCGLUOECLHPF3KSXHPXTSTJ7E3JF6MQ5EZYY',
  'NLT:GAX25ZVO4JVPEDK3R7EUFCGVI5XCOQGMVGQNZVFLGY2RWTBIQBW2ZNLT',
  'USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN',
].join('\n');

interface Kept {
  text: string;
  notes: Record<string, Note>;
}

const DRAWER = 'dudkey list';

function kept(): Kept {
  try {
    return { text: '', notes: {}, ...JSON.parse(localStorage.getItem(DRAWER) ?? '{}') };
  } catch {
    return { text: '', notes: {} };
  }
}

function keep(change: Partial<Kept>): void {
  try {
    localStorage.setItem(DRAWER, JSON.stringify({ ...kept(), ...change }));
  } catch {
    // A private window keeps nothing. The answers of today are there all the same.
  }
}

const small = (...words: (string | Node)[]) => el('p', { className: 'small' }, ...words);
const codeOf = (name: string) => name.split(':')[0]!;

const field = el('textarea', {
  rows: 6,
  placeholder: 'CODE:ISSUER\nCODE:ISSUER',
  spellcheck: false,
  autocapitalize: 'off',
});
const look = el('button', { className: 'arrow', type: 'submit' }, 'Look at all of them');
const example = el('button', { className: 'plain', type: 'button' }, 'Try it with four known ones');
const said = el('p', { className: 'small duds', role: 'status' });
const answers = el('div', { className: 'answers' });
const form = el(
  'form',
  { noValidate: true },
  el(
    'p',
    {},
    'Do you sell, show or hold more than one? Paste them all, the way your spreadsheet has them. ',
    'It costs nothing, and works for mainnet and testnet.',
  ),
  el('label', {}, 'Code and issuer of each, one in a line', field),
  el('p', { className: 'choices' }, look, example),
  said,
);

form.onsubmit = (event) => {
  event.preventDefault();
  void lookAtList();
};
example.onclick = () => {
  field.value = EXAMPLE;
  void lookAtList();
};

/** What somebody has sent as a link. It must not take the place of one's own list. */
const sent = [...new URLSearchParams(location.search).keys()].join('\n');

async function lookAtList(): Promise<void> {
  const { tokens, unread } = tokensIn(field.value);
  said.textContent = '';
  if (tokens.length === 0) {
    said.textContent = 'We found no token in that. Each line needs a code and its issuer.';
    return;
  }
  if (tokens.length > AT_MOST) {
    said.textContent = `These are ${tokens.length}. This page looks at ${AT_MOST} at once. The command line takes more.`;
    return;
  }
  if (field.value !== sent) keep({ text: field.value });
  const free = hold(look, example);
  show({ lit: false });
  paint(String(tokens.length));

  const lines = new Map(tokens.map((name) => [name, waits(name)]));
  answers.replaceChildren(listRow([...lines.values()], unread));
  let read = 0;
  const step = Math.ceil(tokens.length / 10);
  say(`Looking at ${tokens.length}.`);
  const all = await lookAtAll(tokens, decideOne, (name, answer) => {
    lines.get(name)!.replaceWith(told(name, answer));
    read += 1;
    // A voice reads each of these out.
    if (read % step === 0) say(`${read} of ${tokens.length} seen.`);
  });
  finish(all, unread);
  free();
}

/** Mainnet has no pots yet, so this asks about the lock alone. The page of a token has the rest. */
async function decideOne(name: string): Promise<Looked> {
  const token = parseToken(name);
  return decideAbout(await netOf(token), token, { days: USUAL_DAYS, xlm: 0n });
}

const item = (className: string, name: string | Node, words: string) =>
  el('li', { className }, el('span', {}, name), el('span', {}, words));
const waits = (name: string) => item('unread', codeOf(name), 'One moment.');

function told(name: string, answer: Looked | Error): HTMLElement {
  const rank = rankOf(answer);
  if (answer instanceof Error) return item(rank, codeOf(name), `${answer.message}.`);
  const link = el('a', { href: tokenAt(name, answer.report.network) }, codeOf(name));
  return item(rank, link, reasonOf(answer));
}

const listRow = (lines: HTMLElement[], unread: string[]) =>
  row(
    'What we see',
    el(
      'ul',
      { className: 'rules tokens' },
      ...lines,
      ...unread.map((line) => item('unread', '?', `We found no token in this line: ${line}`)),
    ),
    small(
      'The name leads to all that we know about a token. One that is meant to grow, like a ',
      'stablecoin, says so here as well.',
    ),
  );

function finish(all: Map<string, Looked | Error>, unread: string[]): void {
  const before = kept().notes;
  const { news, notes } = compare(before, all);
  keep({ notes });
  const headline = `${inShort(all)}.`;
  const ranks = new Set([...all.values()].map(rankOf));
  if (ranks.has('grows')) show({ ajar: true, neon: 'vacancy' });
  else if (ranks.has('fine') && ranks.size === 1) show({ neon: 'no vacancy' });
  // Whatever is in doubt stays dark.
  else show({});
  say(headline);
  document.title = `${headline} Dudkey`;
  answers.replaceChildren(
    ...(news.size > 0 ? [newsRow(news, before)] : []),
    listRow(
      byRank(all).map(([name, answer]) => told(name, answer)),
      unread,
    ),
    nextRow(all, news, unread),
  );
}

function newsRow(news: Map<string, News[]>, before: Record<string, Note>): HTMLElement {
  const last = Math.min(...[...news.keys()].map((name) => before[name]!.time));
  const lines = [...news].flatMap(([name, all]) =>
    all.map(({ words, bad }) => item(bad ? 'grows' : 'fine', codeOf(name), `${words}.`)),
  );
  return row(
    'Since last time',
    el('p', { className: 'lead' }, lines.length > 0 ? 'This has changed:' : 'Nothing has changed.'),
    ...(lines.length > 0 ? [el('ul', { className: 'rules tokens' }, ...lines)] : []),
    small(`You looked last on ${momentAt(last)}.`),
  );
}

function nextRow(
  all: Map<string, Looked | Error>,
  news: Map<string, News[]>,
  unread: string[],
): HTMLElement {
  const file = `data:application/json,${encodeURIComponent(listToJson(all, news, unread))}`;
  return row(
    'Next time',
    el(
      'p',
      {},
      'What we saw stays in this browser, and goes nowhere else. Come back tomorrow, and this page ',
      'says what has changed: a new way to make more, or money that is gone.',
    ),
    copied('The same list as a link, for somebody else', listAt([...all.keys()])),
    small(
      el('a', { href: file, download: 'dudkey-list.json' }, 'Save the answers'),
      ' as data. A server can look every day, and tell you if something has changed: ',
      away(`${REPO}#a-whole-list`, 'how'),
      '.',
    ),
  );
}

$('#register').replaceChildren(row('Your list', form), answers);
field.value = sent || kept().text;
show({ ajar: true, neon: 'vacancy' });
say('Which of yours can still grow?');
if (field.value) void lookAtList();
