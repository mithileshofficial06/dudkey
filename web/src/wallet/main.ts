/**
 * The tokens that a wallet calls verified, on a board like the one behind the desk of a motel: a key
 * hangs where somebody can make more. scripts/lists.ts has looked, and each token leads to its own
 * page, which looks again.
 */

import type { Verdict } from '../../../src/report.ts';
import { called, thousands } from '../../../src/census.ts';
import { shorten } from '../../../src/shorten.ts';
import { dayOf } from '../../../src/time.ts';
import { $, away, copied, el, row } from '../parts.ts';
import { REPO, fileAt, listAt, tokenAt } from '../places.ts';
import { hanging, hook } from '../token/icons.ts';
import { say, show } from '../token/photo.ts';

interface Told {
  readAt: string;
  lists: { by: string; url: string; entries: number; tokens: number }[];
  tokens: {
    token: string;
    on: string[];
    /** The website of whoever has made it, if a list names one. */
    site?: string;
    trustlines: number;
    verdict: Verdict;
    note: string;
  }[];
}
type One = Told['tokens'][number];

const small = (...words: (string | Node)[]) => el('p', { className: 'small' }, ...words);
const lead = (...words: (string | Node)[]) => el('p', { className: 'lead' }, ...words);

/** A website, and where its name may go on in the next line: "ultracapital" and ".xyz". */
const inPieces = (site: string) =>
  site.split('.').flatMap((part, at) => (at > 0 ? [el('wbr', {}), `.${part}`] : [part]));

/** "A, B and C" */
const together = (parts: Node[]) =>
  parts.flatMap((part, at) => {
    const before = at === 0 ? '' : at === parts.length - 1 ? ' and ' : ', ';
    return [before, part];
  });

try {
  const answer = await fetch(fileAt('lists.json'));
  const told = (await answer.json().catch(() => undefined)) as Told | undefined;
  if (!answer.ok || !told) throw new Error('The list did not arrive');
  tell(told);
} catch (error) {
  say('Nobody could look.');
  $('#register').replaceChildren(row('Sorry', lead(`${(error as Error).message}.`)));
}

/** A hook for each token, the ones that most accounts are set up for first. */
function board(tokens: One[], bow?: Parameters<typeof hanging>[1]): HTMLElement {
  const sorted = [...tokens].sort((a, b) => b.trustlines - a.trustlines);
  const names = sorted.map(({ token }) => called(token));
  return el(
    'ul',
    { className: 'board' },
    ...sorted.map(({ token, on, site, trustlines }) => {
      const [, issuer = ''] = token.split(':');
      const name = called(token);
      const isShared = names.filter((one) => one === name).length > 1;
      const link = el(
        'a',
        { href: tokenAt(token, 'mainnet') },
        bow ? hanging(issuer, bow) : hook(),
        name,
        // Nobody could tell them apart by their names.
        ...(isShared ? [el('small', {}, ...(site ? inPieces(site) : [shorten(issuer)]))] : []),
      );
      link.title = `${site ? `Made by ${site}. ` : ''}${thousands(trustlines)} accounts are set up to hold it. On the list of ${on.join(', ')}`;
      return el('li', {}, link);
    }),
  );
}

function tell({ readAt, lists, tokens }: Told): void {
  const are = (...verdicts: Verdict[]) =>
    tokens.filter(({ verdict }) => verdicts.includes(verdict));
  const open = are('open');
  const leaking = are('leaking', 'broken');
  const unsure = are('unsure');
  const final = are('locked', 'sealed', 'backed');
  const unread = lists.reduce((sum, { entries, tokens }) => sum + entries - tokens, 0);
  show({ ajar: true, neon: 'vacancy' });
  say(`More can be made of ${open.length + leaking.length} out of ${tokens.length}.`);
  $('#serial').replaceChildren(el('b', {}, dayOf(readAt)), ' read on mainnet');
  $('#register').replaceChildren(
    row(
      'Verified',
      lead(
        'A wallet calls a token verified if it is on a list. Whether more of it can be made is not on ',
        'the list.',
      ),
      el(
        'p',
        {},
        'The wallet Varial starts with those of ',
        ...together(lists.map(({ by, url }) => away(url, by))),
        `. We looked at the ${tokens.length} ordinary Stellar tokens on them. Press one, and its `,
        'page looks again, right now. Do you have others? ',
        el('a', { href: listAt([]) }, 'Paste your own list'),
        '.',
      ),
      small(
        'BTC, ETH or XRP on these lists are not the coins themselves. They are tokens on Stellar that ',
        'somebody has made. Where two have the same name, the website of their maker stands below it.',
      ),
    ),
    row(
      'A key hangs',
      lead(`${open.length} have an issuer with a key.`),
      small(
        'That is no fault. A dollar has to grow with the money in the bank. But whoever holds one ',
        'should know it.',
      ),
      board(open, 'round'),
    ),
    ...(leaking.length > 0
      ? [
          row(
            'Another key',
            lead(`${leaking.length} have a locked issuer, and more can be made all the same.`),
            small(
              'A contract can do it, and that may be the plan. Whoever looks at the issuer alone takes ',
              'them for finished.',
            ),
            board(leaking, 'square'),
          ),
        ]
      : []),
    row(
      'No key found',
      lead(`Of ${final.length} we found no way to make more.`),
      board(final),
      ...(unsure.length > 0
        ? [small(`For ${unsure.length} more we could not look everywhere.`), board(unsure)]
        : []),
    ),
    row(
      'For a wallet',
      lead('A wallet or an exchange can show this next to a token.'),
      copied('All of it is one file, and it is made anew every week', fileAt('lists.json')),
      small(
        `The ${final.length} without a key are also `,
        away(fileAt('final.json'), 'a list of their own'),
        ', in the form that wallets read. Varial can take it, but it only shows whether a token is ',
        'on some list, and not on which. So it needs a line of text more to say this.',
      ),
    ),
    row(
      'For a list',
      el(
        'p',
        {},
        'Whoever keeps such a list can put the answer into it, because the standard has a field for ',
        'notes. ',
        away(`${REPO}#for-a-wallet-or-a-list`, 'How that works'),
        '.',
      ),
      copied(
        'This gives back the same list with a note about each token',
        'npm run --silent dudkey -- notes ADDRESS --json',
      ),
    ),
    row(
      'Careful',
      el(
        'p',
        {},
        'This is about how many there are, and not about what they are worth. ',
        ...(unread > 0
          ? [
              `${unread} more on these lists are contracts of their own. Dudkey does not read those. `,
            ]
          : []),
        away(`${REPO}/blob/main/data/lists.json`, 'Everything we found'),
        ' and ',
        away(`${REPO}/blob/main/scripts/lists.ts`, 'how'),
        '.',
      ),
    ),
  );
}
