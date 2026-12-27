/** The page without a token: which one do you want to see? */

import { summary, thousands } from '../../../src/census.ts';
import { furnish } from '../../../src/rooms.ts';
import { issuerOf, parseToken } from '../../../src/token.ts';
import { lastCount } from '../census.ts';
import { TEST, addressOf, newcomer } from '../nets.ts';
import { el, hold, line, sorry, waiting } from '../parts.ts';
import { goTo, receiptAt, walletAt } from '../places.ts';
import * as drawer from './drawer.ts';
import { row } from './register.ts';

/** Goes to the page of a token. People paste all kinds of things, also links to an explorer. */
function visit(text: string): void {
  const [found] = /[a-zA-Z0-9]{1,12}[:-]G[A-Z2-7]{55}/.exec(text) ?? [text];
  const token = parseToken(found);
  location.search = `${token.getCode()}-${issuerOf(token)}`;
}

/** The field for any token of either network. */
export function searchRow(label: string): HTMLElement {
  const input = el('input', {
    name: 'token',
    placeholder: 'CODE:ISSUER',
    autocomplete: 'off',
    autocapitalize: 'off',
    spellcheck: false,
  });
  const said = el('p', { className: 'small duds', role: 'status' });
  const form = el(
    'form',
    {},
    el(
      'label',
      {},
      'Code and issuer, or a link to it in an explorer',
      el(
        'span',
        { className: 'line' },
        input,
        el('button', { className: 'arrow', type: 'submit' }, 'Look'),
      ),
    ),
    said,
  );
  form.onsubmit = (event) => {
    event.preventDefault();
    try {
      visit(input.value);
    } catch (error) {
      said.textContent = `${(error as Error).message}.`;
    }
  };
  return row(label, form);
}

/** Whoever has to look at many comes back, and wants to know what has changed. */
export const listRow = (): HTMLElement =>
  row(
    'Many at once',
    el(
      'p',
      {},
      el('a', { href: '../list/' }, 'Paste a whole list'),
      ', and see which of them can still grow. The next time it says what has changed. Or look at ',
      el('a', { href: walletAt() }, 'the ones that wallets call verified'),
      '.',
    ),
  );

/** Makes a token on testnet that has what real ones collect over the years. */
export function makeRow(): HTMLElement {
  const input = el('input', {
    name: 'code',
    value: 'TRYME',
    maxLength: 12,
    autocomplete: 'off',
    spellcheck: false,
  });
  const button = el('button', { className: 'arrow', type: 'submit' }, 'Make it');
  const log = el('ol', { className: 'log', ariaLive: 'polite' });
  const form = el(
    'form',
    {},
    el(
      'p',
      {},
      'Make a token on testnet and seal it yourself. It comes with what real tokens collect ',
      'over the years: a second signer, a partner who may still mint, an offer that still sells.',
    ),
    el('label', {}, 'What to call it', el('span', { className: 'line' }, input, button)),
    log,
  );
  form.onsubmit = async (event) => {
    event.preventDefault();
    const free = hold(button);
    log.replaceChildren(waiting('Filling a purse from the testnet tap'));
    try {
      const code = input.value.trim();
      if (!/^[a-zA-Z0-9]{1,12}$/.test(code)) {
        throw new Error('A name has up to 12 letters and digits');
      }
      const payer = await newcomer(TEST);
      log.querySelector('.waits > span')!.textContent = `Making ${code}`;
      const { token, master, holder } = await furnish(TEST, payer, code, (what, { hash }) =>
        log.lastElementChild!.before(
          line(`${code}: ${what}`, { ok: true, link: receiptAt(hash!) }),
        ),
      );
      const keys = { master: master.secret(), holder: holder.secret() };
      drawer.put(TEST, token, { ...keys, home: payer.address });
      goTo(addressOf(token, 'testnet'));
    } catch (error) {
      log.lastElementChild!.replaceWith(sorry(error, ''));
      free();
    }
  };
  return row('Try it', form);
}

/** The tokens that the last scan of mainnet found open although their issuer is locked. */
export function leaksRow(): HTMLElement {
  const place = el('div', {}, el('p', { className: 'small' }, 'One moment.'));
  const list = row('Left open', place);
  list.id = 'left-open';
  void lastCount()
    .then((census) => {
      const { leaking } = census;
      const told = summary(census);
      const lines = leaking.map(({ token, holders, ways }) => {
        const [code = '', issuer] = token.split(':');
        return el(
          'li',
          {},
          el('a', { href: `?${code}-${issuer}` }, code),
          el('span', {}, holders === 1 ? '1 holder' : `${thousands(holders)} holders`),
          el('span', {}, LEFT[ways[0]!.way] ?? 'more can be made'),
        );
      });
      place.replaceChildren(
        el(
          'p',
          {},
          `The issuers of these ${leaking.length} tokens are locked, and more can be made all the same: `,
          `${told.selling} through an offer that stayed open, ${told.contracts} through another contract.`,
        ),
        el('ul', { className: 'leaks' }, ...lines),
        el(
          'p',
          { className: 'small' },
          `From all entries of the mainnet ledger, read on ${told.day}. A holder is an account that `,
          'has some of it.',
        ),
      );
      if (location.hash === `#${list.id}`) list.scrollIntoView();
    })
    .catch(() =>
      place.replaceChildren(el('p', { className: 'small' }, 'The list did not arrive.')),
    );
  return list;
}

/** What was left open, in a few words. */
const LEFT: Record<string, string> = {
  offer: 'an offer still sells',
  admin: 'another contract can mint',
  allowance: 'an allowance is still open',
};
