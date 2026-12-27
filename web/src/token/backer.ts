/** Money of anybody on a token that is locked already. Its issuer cannot do this any more. */

import { StrKey, type Transaction } from '@stellar/stellar-sdk';
import { pretty } from '../../../src/amount.ts';
import { called } from '../../../src/census.ts';
import { countsToday, noMoney } from '../../../src/money.ts';
import type { Party } from '../../../src/network.ts';
import { endOf } from '../../../src/plan.ts';
import { inspect } from '../../../src/report.ts';
import { canReceive, fillPot } from '../../../src/seal.ts';
import { shorten } from '../../../src/shorten.ts';
import { dayAt } from '../../../src/time.ts';
import { issuerOf } from '../../../src/token.ts';
import { newcomer } from '../nets.ts';
import { el, hold, sorry } from '../parts.ts';
import { FORGOTTEN, type Job, field, howMany, mayMissSome, stay, unitsIn } from './locksmith.ts';
import { paidRow } from './register.ts';
import { askIn } from './signing.ts';
import * as wallet from './wallet.ts';

export function bet({ net, token, spenders, report, again }: Job): HTMLElement {
  const code = called(token);
  const xlm = field('XLM on it', { value: '100', inputMode: 'decimal' });
  const days = field('Days that it stays there', { value: '365', inputMode: 'numeric' });
  const refund = field('Who gets it back if nobody wins it', {
    placeholder: 'G..., or nothing for the one who pays',
  });
  const most = howMany(token, report.supply);
  const risk = el('input', { type: 'checkbox' });
  const byWallet = el('button', { className: 'arrow', type: 'submit' }, 'Pay with my wallet');
  const byTap = el(
    'button',
    { className: 'arrow quiet', type: 'button' },
    'Pay with free test money',
  );
  const place = el('div', { className: 'place' });
  const form = el(
    'form',
    { className: 'terms', noValidate: true },
    el(
      'p',
      {},
      ...(countsToday(report).length > 0 ? [] : [`${noMoney(report)}. `]),
      'Anybody can put some on it: an exchange that lists it, a pool that lends against it, you. ',
      `Whoever can still make more ${code} takes the money. If nobody does, it goes back.`,
    ),
    el('div', { className: 'pair' }, xlm.label, days.label),
    refund.label,
    ...(mayMissSome(report) ? [most.label] : []),
    ...(report.complete
      ? []
      : [
          el(
            'label',
            { className: 'risk' },
            risk,
            'I know that an allowance from long ago may still be alive, and that I lose the money then.',
          ),
        ]),
    el('p', { className: 'choices' }, byWallet, byTap),
  );

  const pay = async (find: (amount: bigint, tell: (what: string) => void) => Promise<Party>) => {
    const free = hold(byWallet, byTap, xlm.input, days.input, refund.input, most.input, risk);
    const said = el('p', { className: 'small', role: 'status' });
    const tell = (what: string) => {
      said.textContent = what;
      place.replaceChildren(said);
    };
    tell('One moment.');
    try {
      if (!report.complete && !risk.checked) {
        throw new Error('Tick the box above, if you want to take that risk');
      }
      const amount = unitsIn(xlm.input);
      if (amount <= 0n) throw new Error('A pot needs some XLM');
      const ends = stay(days.input);
      // The page may have been open for hours.
      const now = await inspect(net, token, spenders);
      if (now.ways.length > 0) throw new Error(`Somebody can make more ${code} now`);
      if (report.complete && !now.complete) throw new Error(FORGOTTEN);
      const back = refund.input.value.trim();
      if (back && !StrKey.isValidEd25519PublicKey(back)) {
        throw new Error('That is not an account that the money can go back to');
      }
      const payer = await find(amount, tell);
      const refundTo = back || payer.address;
      await canReceive(net, issuerOf(token), refundTo);
      const terms = {
        funder: payer.address,
        refundTo,
        xlm: amount,
        ends: endOf(ends, now.time),
        ...(mayMissSome(report) && { most: unitsIn(most.input) }),
      };
      const { answer } = await fillPot(net, token, payer, terms, report.hasContract);
      again(
        paidRow(
          `${pretty(amount)} XLM are in pot ${Number(answer.value)} now.`,
          answer,
          `If nobody wins them, anybody can send them back to ${shorten(refundTo)} after ${dayAt(terms.ends)}. `,
        ),
      );
    } catch (error) {
      place.replaceChildren(el('ul', { className: 'log' }, sorry(error, '')));
      free();
    }
  };
  form.onsubmit = (event) => {
    event.preventDefault();
    void pay(async (amount, tell) => {
      const address = await wallet.withMoney(net, tell);
      const paid = `${pretty(amount)} XLM`;
      const what = ({ operations: [step] }: Transaction) =>
        step?.type === 'invokeHostFunction' && step.func.type === 'hostFunctionTypeCreateContract'
          ? `The pot reads ${code} through a contract of its own, and nobody has turned that on yet. This does, and costs only the fee. After it you sign for the ${paid}.`
          : `You pay ${paid} into the pot.`;
      return { address, keys: [], ask: askIn(place, net, what, tell) };
    });
  };
  // Somebody without a wallet can try it too. The page makes an account and forgets it.
  byTap.onclick = () => void pay(() => newcomer(net));
  return el('div', {}, form, place);
}
