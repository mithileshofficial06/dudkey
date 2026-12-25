/**
 * The badge of a token: a key tag that says whether more can be made. One SVG with
 * outlined letters, so it looks the same everywhere and loads nothing.
 */

import { pretty } from './amount.ts';
import letters from './letters.json' with { type: 'json' };
import { type Report, type Verdict, stands } from './report.ts';
import { issuerOf, parseToken } from './token.ts';

type Step = [string, ...number[]];
const LETTERS = letters as unknown as Record<string, { width: number; steps: Step[] }>;
const SPACE = 0.22;

const HEIGHT = 72;
/** Where the words start: to the right of the keyhole. */
const LEFT = 62;

const PAINT: Record<Verdict, { tag: string; words: string }> = {
  sealed: { tag: '#1f6b67', words: '#fbf1dc' },
  locked: { tag: '#e9dcbd', words: '#1b2426' },
  leaking: { tag: '#b5432b', words: '#fbf1dc' },
  open: { tag: '#b5432b', words: '#fbf1dc' },
  broken: { tag: '#b5432b', words: '#fbf1dc' },
};

/** What the badge says, in two lines. */
export function badgeWords({ token, verdict, pots, ways }: Report): [string, string] {
  const code = token.split(':')[0]!;
  switch (verdict) {
    case 'sealed':
      return [`No more ${code} can be made`, `${money(pots, token)} XLM say so`];
    case 'locked':
      return [`No key to ${code} found`, 'But no money says so'];
    case 'leaking':
      return [`More ${code} can be made`, `Locked, with ${count(ways.length, 'way')} left open`];
    case 'open':
      return [`More ${code} can be made`, 'The issuer has a key'];
    case 'broken':
      return [`${code} broke its promise`, 'Somebody made more and took the pot'];
  }
}

/** `seen` puts a date on it. A picture that is saved somewhere does not know what happens later. */
export function badge(report: Report, seen?: Date): string {
  const [first, second] = badgeWords(report);
  const { tag, words } = PAINT[report.verdict];
  const small = seen ? `${second}, ${day(seen)}` : second;
  const one = outline(first.toUpperCase().replace(...own(report)), 25, LEFT, 38.5, 0.05);
  const two = outline(small.toUpperCase(), 10.5, LEFT, 57.5, 0.13);
  const wide = Math.ceil(Math.max(one.end, two.end) + 20);
  const shape = `M0 36 30 1H${wide - 1}V71H30Z`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${wide} ${HEIGHT}" width="${wide}" height="${HEIGHT}" role="img">`,
    `<title>${first}. ${small}. Seen at ledger ${report.ledger} by Dudkey</title>`,
    `<path fill="${tag}" d="${shape}"/>`,
    `<path fill="none" stroke="${words}" stroke-opacity=".45" d="M6.5 36 32.6 5.5H${wide - 5.5}V66.5H32.6Z"/>`,
    `<path fill="${words}" d="M36 21a9 9 0 0 0-4.9 16.55L28 53h16l-3.1-15.45A9 9 0 0 0 36 21Z"/>`,
    `<path fill="${words}" d="${one.path}${two.path}"/>`,
    '</svg>',
  ].join('');
}

/** The money that the issuer has bet and cannot take away now. */
export function money(pots: Report['pots'], token: string): string {
  const issuer = issuerOf(parseToken(token));
  const own = pots.filter((pot) => pot.funder === issuer && stands(pot));
  return pretty(own.reduce((sum, { xlm }) => sum + xlm, 0n));
}

export const count = (number: number, what: string) =>
  number === 1 ? `one ${what}` : `${number} ${what}s`;

const day = (date: Date) =>
  date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** Codes keep their small letters: yXLM is not YXLM. */
const own = ({ token }: Report): [string, string] => {
  const code = token.split(':')[0]!;
  return [code.toUpperCase(), code];
};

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
