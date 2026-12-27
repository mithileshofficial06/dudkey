/**
 * The badge of a token: a key tag that says whether more can be made. One SVG with
 * outlined letters, so it looks the same everywhere and loads nothing.
 *
 * A picture outlives what it shows, and anybody can give a token the name of another one.
 * So every badge carries who made the token, on which network, and the day we looked. Whoever
 * borrows the name of a larger token gets a warning on it, and never the green one. And it says
 * what we found, not what we hope: "no key found", never "no more can be made".
 */

import { pretty } from './amount.ts';
import { called, takenFor } from './census.ts';
import letters from './letters.json' with { type: 'json' };
import { countsToday, inPots, noMoney } from './money.ts';
import type { Pot, Proof } from './pot.ts';
import { type Report, type Verdict, byContract } from './report.ts';
import { shorten } from './shorten.ts';
import { issuerOf, parseToken } from './token.ts';

type Step = [string, ...number[]];
const LETTERS = letters as unknown as Record<string, { width: number; steps: Step[] }>;
const SPACE = 0.22;

const HEIGHT = 72;
/** Where the words start: to the right of the keyhole. */
const LEFT = 62;

interface Paint {
  tag: string;
  words: string;
}
const TEAL: Paint = { tag: '#1f6b67', words: '#fbf1dc' };
const PAPER: Paint = { tag: '#e9dcbd', words: '#1b2426' };
const RED: Paint = { tag: '#b5432b', words: '#fbf1dc' };

const PAINT: Record<Verdict, Paint> = {
  sealed: TEAL,
  backed: TEAL,
  locked: PAPER,
  unsure: PAPER,
  leaking: RED,
  open: RED,
  broken: RED,
};

/** What somebody showed who took the pot of an issuer. */
const SHOWN: Record<Proof['by'], string> = {
  issuer: 'An old key still worked',
  allowance: 'An old allowance still worked',
  admin: 'Its contract obeyed somebody else',
  holders: 'There were more than it said',
};

/** What we found, in two lines. */
export function badgeWords(report: Report): [string, string] {
  const { token, verdict, pots, ways, breaches } = report;
  const code = called(token);
  const issuer = issuerOf(parseToken(token));
  const good = countsToday(report);
  const pays = (who: string, some: Pot[]) =>
    `${who} pays ${inPots(some)} to whoever has one` +
    (breaches > 0 ? `, after ${count(breaches, 'broken promise')}` : '');
  switch (verdict) {
    case 'sealed': {
      const own = good.filter(({ funder }) => funder === issuer);
      return [`No key to ${code} found`, pays('Its issuer', own)];
    }
    case 'backed':
      return [`No key to ${code} found`, pays('Somebody', good)];
    case 'locked':
      return [`No key to ${code} found`, noMoney(report)];
    case 'unsure': {
      const reward = good.length > 0 ? `. ${inPots(good)} for whoever has it` : '';
      return [`No key to ${code} found so far`, `An old allowance may be missing${reward}`];
    }
    case 'leaking':
      if (byContract(ways)) return [`More ${code} can be made`, 'Only by the rules of a contract'];
      return [`More ${code} can be made`, `Locked, with ${count(ways.length, 'way')} left open`];
    case 'open':
      return [`More ${code} can be made`, 'The issuer has a key'];
    case 'broken': {
      const last = pots.findLast(({ funder, broken }) => funder === issuer && broken)!;
      return [
        `${code} broke its promise`,
        `${SHOWN[last.broken!.how]}. The finder got ${pretty(last.xlm)} XLM`,
      ];
    }
  }
}

export function badge(report: Report): string {
  const { token, network, time, verdict, ledger, namesake } = report;
  const maker = shorten(issuerOf(parseToken(token)));
  const code = token.split(':')[0]!;
  const made = `Made by ${maker} on ${network}. Seen on ${day(time)}`;
  const [found, money] = badgeWords(report);
  const other = takenFor(token, namesake);
  return tag(
    other ? [found, `Not the ${other}`, `${money}. ${made}`] : [found, money, made],
    other && PAINT[verdict] === TEAL ? PAPER : PAINT[verdict],
    `At ledger ${ledger}, by Dudkey`,
    code,
  );
}

/** Instead of a badge, if we could not look. An empty place would leave people guessing. */
export const noBadge = (why: string) =>
  tag(['Nobody could look', why, 'Try again in a minute'], PAPER, 'Dudkey');

/** Draws the tag. `code` is a name in it that keeps its small letters: yXLM is not YXLM. */
function tag(
  [first, second, third]: [string, string, string],
  paint: Paint,
  end: string,
  code = '',
): string {
  const capitals = (text: string) => text.toUpperCase().replace(code.toUpperCase(), code);
  const lines = [
    outline(capitals(first), 23, LEFT, 34, 0.05),
    outline(second.toUpperCase(), 9.5, LEFT, 48.5, 0.13),
    outline(third.toUpperCase(), 7, LEFT, 60, 0.13),
  ];
  const wide = Math.ceil(Math.max(...lines.map((line) => line.end)) + 20);
  const shape = `M0 36 30 1H${wide - 1}V71H30Z`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${wide} ${HEIGHT}" width="${wide}" height="${HEIGHT}" role="img">`,
    `<title>${escaped(`${first}. ${second}. ${third}. ${end}`)}</title>`,
    `<path fill="${paint.tag}" d="${shape}"/>`,
    `<path fill="none" stroke="${paint.words}" stroke-opacity=".45" d="M6.5 36 32.6 5.5H${wide - 5.5}V66.5H32.6Z"/>`,
    `<path fill="${paint.words}" d="M36 21a9 9 0 0 0-4.9 16.55L28 53h16l-3.1-15.45A9 9 0 0 0 36 21Z"/>`,
    `<path fill="${paint.words}" d="${lines.map(({ path }) => path).join('')}"/>`,
    '</svg>',
  ].join('');
}

/** An error can repeat what somebody wrote into the address of a page. It has to stay text. */
const escaped = (text: string) => text.replace(/[&<>"]/g, (sign) => `&#${sign.charCodeAt(0)};`);

export const count = (number: number, what: string) =>
  number === 1 ? `one ${what}` : `${number} ${what}s`;

/** By the clock of the network, so that everybody sees the same day. */
const day = (time: number) =>
  new Date(time * 1000).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** Draws a line of text. `height` is that of a capital, `gap` the space between two letters. */
function outline(text: string, height: number, x: number, base: number, gap: number) {
  let at = x;
  let path = '';
  const round = (value: number) => String(Math.round(value * 100) / 100);
  for (const sign of text) {
    const letter = LETTERS[sign];
    if (!letter) {
      at += SPACE * height;
      continue;
    }
    for (const [kind, ...points] of letter.steps) {
      const placed = points.map((point, i) =>
        round(i % 2 === 0 ? at + point * height : base - point * height),
      );
      path += kind + placed.join(' ');
    }
    at += (letter.width + gap) * height;
  }
  return { path, end: at - gap * height };
}
