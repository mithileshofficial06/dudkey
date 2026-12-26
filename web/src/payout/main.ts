/**
 * Who got paid when a promise broke, and who when it held. A run that has happened, told from its
 * receipts: no wallet, no waiting, and no network that has to answer first.
 */

import receiptsFile from '../../../evidence/receipts.json?url';
import { pretty } from '../../../src/amount.ts';
import { dayAt } from '../../../src/census.ts';
import { type Bought, type Payout, payoutOf } from '../../../src/payout.ts';
import type { Receipt } from '../../../src/receipt.ts';
import { bar } from '../bars.ts';
import { $, away, el } from '../parts.ts';
import { motelAt, receiptAt, tokenAt } from '../places.ts';
import { paint, say, show } from '../token/photo.ts';
import { row } from '../token/register.ts';

const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'];
const ORDER = ['the first', 'the second', 'the third', 'the fourth', 'the fifth', 'the sixth'];

const small = (...words: (string | Node)[]) => el('p', { className: 'small' }, ...words);
const lead = (...words: (string | Node)[]) => el('p', { className: 'lead' }, ...words);
const receipt = (hash: string, words = 'receipt') => away(receiptAt(hash), words);
const sum = (sales: Bought[], key: 'price' | 'atOnce' | 'kept' | 'units') =>
  sales.reduce((all, one) => all + one[key], 0n);

try {
  const answer = await fetch(receiptsFile);
  const { receipts } = (await answer.json()) as { receipts: Receipt[] };
  tell(payoutOf(receipts, 'BYBOOK'), payoutOf(receipts, 'SEALED'));
} catch (error) {
  say('Nobody could look.');
  $('#register').replaceChildren(row('Sorry', lead(`${(error as Error).message}.`)));
}

function tell(broken: Payout, kept: Payout): void {
  const { sales, pot, token } = broken;
  const won = pot.won!;
  const day = dayAt(Date.parse(won.time) / 1000);
  const back = pretty(sum(sales, 'kept'));
  const code = token.split(':')[0]!;
  const people = COUNT[sales.length]!;
  show({ ajar: true, money: false, neon: 'vacancy' });
  paint(code);
  say(`${people} buyers got ${back} XLM back.`);
  $('#serial').replaceChildren(el('b', {}, day), ' recorded on testnet');
  $('#register').replaceChildren(
    row(
      'The promise',
      lead(`There will never be more than a million ${code}.`),
      el(
        'p',
        {},
        'Its team turned off the master key, the way most guides say, and put ',
        receipt(pot.opened, `${pretty(pot.xlm)} XLM`),
        ' of its own on that. ',
        `But a partner had an old allowance, and that still worked: ${pretty(1n)} ${code} more.`,
      ),
    ),
    row(
      'The buyers',
      lead(
        `${people} people had bought ${code} with a warranty. They paid ${pretty(sum(sales, 'price'))} XLM, `,
        `and ${back} came back.`,
      ),
      bar([
        { xlm: sum(sales, 'atOnce'), words: 'went to the seller at once', kind: 'gone' },
        { xlm: sum(sales, 'kept'), words: 'waited with a contract', kind: 'stays' },
      ]),
      bar([
        { xlm: sum(sales, 'atOnce'), words: 'stay with the seller', kind: 'gone' },
        ...sales.map(({ kept, settled }, at) => ({
          xlm: kept,
          words: [`back to ${ORDER[at]}, `, receipt(settled)],
          kind: 'back' as const,
        })),
      ]),
      small(
        `They keep their ${pretty(sum(sales, 'units'))} ${code} as well. What they paid: `,
        ...sales.flatMap(({ bought }, at) => [
          at > 0 ? ', ' : '',
          receipt(bought, `receipt ${at + 1}`),
        ]),
        '.',
      ),
    ),
    row(
      'The finder',
      el('p', { className: 'amount' }, `${pretty(pot.xlm)} XLM `, el('span', {}, 'the pot')),
      el(
        'p',
        {},
        'They went to the partner, who had shown the contract that more can be made. That was the ',
        'money of the team, and not of the buyers. A program paid it, and nobody had to agree. ',
        receipt(won.transaction),
      ),
    ),
    otherRow(kept),
    row(
      'Your turn',
      el(
        'p',
        { className: 'choices' },
        el('a', { className: 'arrow', href: motelAt('?recorded#office') }, 'Walk through that run'),
        el(
          'a',
          { className: 'arrow quiet', href: motelAt('#office') },
          'Do it yourself on testnet',
        ),
      ),
      small(
        'The first shows each step of that day and takes about a minute. The second makes new tokens ',
        'for you and takes five. Neither needs a wallet.',
      ),
    ),
    row(
      'Careful',
      el(
        'p',
        {},
        'All of this was test money, and we played every part ourselves: the team, the buyers and ',
        `the partner. The amounts are what the network has booked on ${day}, without the fees. `,
        away(
          'https://github.com/mithileshofficial06/dudkey/blob/main/evidence/testnet-run.md',
          'Everything that was tried that day',
        ),
        '.',
      ),
      small(
        'Both tokens are still there: ',
        el('a', { href: tokenAt(token, 'testnet') }, code),
        ' and ',
        el('a', { href: tokenAt(kept.token, 'testnet') }, kept.token.split(':')[0]!),
        '.',
      ),
    ),
  );
}

/** The other end of a sale. It must not sound like more than it is. */
function otherRow({ token, sales, pot }: Payout): HTMLElement {
  const code = token.split(':')[0]!;
  return row(
    'If it holds',
    lead(`${code} got the better lock, and ${COUNT[sales.length]!.toLowerCase()} buyer.`),
    bar([
      { xlm: sum(sales, 'atOnce'), words: 'went to the seller at once', kind: 'gone' },
      ...sales.map(({ kept, settled }) => ({
        xlm: kept,
        words: ['waited, and then went to the seller, ', receipt(settled)],
        kind: 'stays' as const,
      })),
    ]),
    small(
      `Nobody had taken the ${pretty(pot.xlm)} XLM of its pot with a proof when the time was over. `,
      'That is all it says. It does not say that no more can ever be made.',
    ),
  );
}
