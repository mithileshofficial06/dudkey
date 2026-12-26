/** What an exchange or a lender hears if they ask about this token: yes or no, and why. */

import type { Asset } from '@stellar/stellar-sdk';
import { type Rule, decide } from '../../../src/decide.ts';
import { lootOf } from '../../../src/market.ts';
import type { Net } from '../../../src/network.ts';
import type { Report } from '../../../src/report.ts';
import { el } from '../parts.ts';
import { row } from './register.ts';

/** For so many days the money has to stay. Whoever lists a token can ask again every day. */
export const DAYS = 7;

export function decisionRow(net: Net, token: Asset, report: Report): HTMLElement {
  const place = el('div');
  const tell = (loot?: bigint, trouble?: Rule) => {
    const { yes, rules } = decide(report, { days: DAYS, ...(loot !== undefined && { loot }) });
    if (trouble) rules.push(trouble);
    // As long as one of them is missing there can be a no, but no yes.
    const all = loot !== undefined || trouble !== undefined;
    const wrong = rules.filter(({ ok }) => !ok);
    // That is no bad mark for the token.
    const only = !trouble && wrong.every(({ rule }) => rule === 'money' || rule === 'enough');
    const no = only ? 'Not yet. Only the money is missing.' : 'No.';
    const answer = !yes || trouble ? no : all ? 'Yes.' : 'One moment.';
    // What is missing comes first.
    const sorted = [...wrong, ...rules.filter(({ ok }) => ok)];
    place.replaceChildren(
      el('p', { className: 'lead' }, answer),
      el(
        'ul',
        { className: 'rules' },
        ...sorted.map(({ ok, why }) => el('li', { className: ok ? 'ok' : '' }, `${why}.`)),
      ),
    );
  };
  tell();
  // What new ones would sell for matters only if somebody would have to find a way first.
  if (report.ways.length === 0) {
    lootOf(net, token).then(tell, () =>
      tell(undefined, {
        rule: 'enough',
        ok: false,
        why: 'Nobody could tell us what new ones would sell for',
      }),
    );
  }
  return row(
    'Yes or no',
    el(
      'p',
      { className: 'small' },
      `Is this number final, and will money say so for the next ${DAYS} days? An exchange or a `,
      'lender can ask that in code.',
    ),
    place,
  );
}
