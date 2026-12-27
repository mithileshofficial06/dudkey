/** What an exchange or a lender hears if they ask about this token: yes or no, and why. */

import { rough } from '../../../src/amount.ts';
import { called } from '../../../src/census.ts';
import { type Rule, USUAL_DAYS, decide, minutesOld, unsaid } from '../../../src/decide.ts';
import { lootOf } from '../../../src/market.ts';
import { el } from '../parts.ts';
import type { Job } from './locksmith.ts';
import { row } from './register.ts';

/** Whoever lists a token can ask again every week. Whoever lends against it cannot. */
const USUAL = [7, USUAL_DAYS, 365];

/** How often to look whether this has become old news. A computer may have slept in between. */
const LOOK_AGAIN = 15_000;

/** `choose` hears for how many days the money has to stay, whenever somebody changes it. */
export function decisionRow(
  { net, token, report, again }: Job,
  first: number,
  choose: (days: number) => void,
): HTMLElement {
  const place = el('div', { role: 'status' });
  let days = first;
  let loot: bigint | undefined;
  let trouble: Rule | undefined;
  const tell = () => {
    const minutes = minutesOld(report);
    if (minutes) return place.replaceChildren(...oldNews(minutes, () => again()));
    const decision = decide(report, { days, ...(loot !== undefined && { loot }) });
    const { yes, asked, money, version } = decision;
    const rules = trouble ? [...decision.rules, trouble] : decision.rules;
    // As long as one of them is missing there can be a no, but no yes.
    const all = loot !== undefined || trouble !== undefined;
    const wrong = rules.filter(({ ok }) => !ok);
    // That is no bad mark for the token.
    const only = !trouble && wrong.every(({ rule }) => rule === 'money' || rule === 'enough');
    const few =
      money.deposited > 0n
        ? 'the money behind that is not enough'
        : 'nobody has put money behind that';
    const no = only ? `Not yet. We found no way to make more, but ${few}.` : 'No.';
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
      ...unsaid(decision).map((why) => el('p', { className: 'small' }, `${why}.`)),
      el(
        'p',
        { className: 'small' },
        `Money counts here if it is on a promise of at most ${rough(asked.most)} ${called(report.token)}. `,
        'That is 1 % more than there are, because some may have gone back to the issuer since the promise was made. ',
        `This is version ${version} of our rules, at ledger ${report.ledger.toLocaleString('en')}.`,
      ),
    );
  };
  tell();
  // Whoever comes back to this page after an hour must not find a yes from an hour ago.
  const watch = setInterval(() => {
    if (place.isConnected && !minutesOld(report)) return;
    clearInterval(watch);
    tell();
  }, LOOK_AGAIN);
  // How much waits for a thief matters only if somebody would have to find a way first.
  if (report.ways.length === 0) {
    const missing = (): void => {
      const why = 'Nobody could tell us for how much new ones would sell';
      trouble = { rule: 'enough', ok: false, why };
    };
    lootOf(net, token, report.ledger)
      .then((xlm) => void (loot = xlm), missing)
      .then(tell);
  }
  const choices = [...new Set([...USUAL, first])]
    .sort((a, b) => a - b)
    .map((number) => {
      const input = el('input', { type: 'radio', name: 'days', checked: number === first });
      input.onchange = () => {
        days = number;
        tell();
        choose(number);
      };
      return el('label', {}, input, number === 1 ? '1 day' : `${number} days`);
    });
  return row(
    'Yes or no',
    el(
      'p',
      { className: 'small' },
      'Can no more be made, and is there enough money behind that, for as long as you need it? An ',
      'exchange or a lender can ask this in code.',
    ),
    el(
      'fieldset',
      { className: 'days' },
      el('legend', {}, 'The money has to stay for'),
      ...choices,
    ),
    place,
  );
}

/** Also a server that has stopped leads here, or a computer whose clock is wrong. */
function oldNews(minutes: number, look: () => void): HTMLElement[] {
  const button = el('button', { className: 'arrow', type: 'button' }, 'Look again');
  button.onclick = look;
  return [
    el('p', { className: 'lead' }, 'That was a while ago.'),
    el(
      'p',
      {},
      `All of this is ${minutes.toLocaleString('en')} minutes old. A yes or a no needs news from the last ten.`,
    ),
    el('p', { className: 'choices' }, button),
    el(
      'p',
      { className: 'small' },
      'If that does not help, a server of the network has stopped, or the clock of this computer is wrong.',
    ),
  ];
}
