/** Puts some of a locked token up for sale, with a part of the price that stays back. */

import { Keypair } from '@stellar/stellar-sdk';
import { pretty } from '../../../src/amount.ts';
import { called } from '../../../src/census.ts';
import { type Need, countsToday, explain, judgeAll, mainFlaw } from '../../../src/money.ts';
import type { Party } from '../../../src/network.ts';
import { DAY } from '../../../src/plan.ts';
import { type Report, inspect } from '../../../src/report.ts';
import { dayAt, timeInWords } from '../../../src/time.ts';
import { offerUnits, potFor, whyNot } from '../../../src/warranty.ts';
import { el, hold, sorry } from '../parts.ts';
import { goTo, saleAt } from '../places.ts';
import * as drawer from './drawer.ts';
import { FORGOTTEN, type Job, field, unitsIn } from './locksmith.ts';
import { askIn } from './signing.ts';
import * as wallet from './wallet.ts';

/** How long the money may stay back. The first one is for whoever wants to see how it ends. */
const TIMES = [600, DAY, 30 * DAY, 90 * DAY];

/** Nothing, if no buyer could rely on a pot today. */
export function sellerFor({ net, token, spenders, report }: Job): HTMLElement | undefined {
  if (report.ways.length > 0 || countsToday(report).length === 0) return undefined;
  const code = called(token);
  const { holder } = drawer.look(net, token);
  const units = field(`How many ${code}`, { value: '100', inputMode: 'decimal' });
  const price = field('XLM for all of them', { value: '50', inputMode: 'decimal' });
  const kept = field('XLM of that which wait as a warranty', { value: '40', inputMode: 'decimal' });
  const risk = el('input', { type: 'checkbox' });
  const times = TIMES.map((time, at) => {
    const input = el('input', { type: 'radio', name: 'time', checked: at === 2 });
    return { time, input, label: el('label', {}, input, timeInWords(time)) };
  });
  const which = el('p', { className: 'small', role: 'status' });
  const need = (): Need => ({ time: times.find(({ input }) => input.checked)!.time });
  /** What this form goes by. It moves on only together with what it says about the pot. */
  let known = report;
  const potIn = ({ pots, supply, time }: Report) => potFor(pots, supply, time, need().time);
  const tellPot = () => (which.textContent = behind(known, need()));
  for (const { input } of times) input.onchange = tellPot;
  tellPot();

  const byWallet = el('button', { className: 'arrow', type: 'submit' }, 'Sell with my wallet');
  const byPage = el(
    'button',
    { className: 'arrow quiet', type: 'button' },
    `Sell from the account that has all ${code}`,
  );
  const place = el('div', { className: 'place' });
  const form = el(
    'form',
    { className: 'terms', noValidate: true },
    el(
      'p',
      {},
      `Do people have to believe you that no more ${code} will be made? With a warranty they do `,
      'not. A part of the price waits with a contract. If somebody shows in that time that more can ',
      'be made, the buyer gets it back. If nobody does, it is yours.',
    ),
    units.label,
    el('div', { className: 'pair' }, price.label, kept.label),
    el(
      'fieldset',
      { className: 'days' },
      el('legend', {}, 'For how long after somebody has bought'),
      ...times.map(({ label }) => label),
    ),
    which,
    ...(report.complete
      ? []
      : [
          el(
            'label',
            { className: 'risk' },
            risk,
            'I know that an allowance from long ago may still be alive, and that the buyer gets the money then.',
          ),
        ]),
    el('p', { className: 'choices' }, byWallet, ...(holder ? [byPage] : [])),
  );

  const said = el('p', { className: 'small', role: 'status' });
  const tell = (what: string) => {
    said.textContent = what;
    place.replaceChildren(said);
  };
  const sell = async (find: () => Promise<(what: string) => Party>) => {
    const free = hold(
      ...[byWallet, byPage, units.input, price.input, kept.input, risk],
      ...times.map(({ input }) => input),
    );
    tell('One moment.');
    try {
      if (!report.complete && !risk.checked) {
        throw new Error('Tick the box above, if you want to take that risk');
      }
      const terms = {
        units: unitsIn(units.input),
        price: unitsIn(price.input),
        kept: unitsIn(kept.input),
        time: need().time,
      };
      if (terms.kept > terms.price) throw new Error('More would stay back than they cost');
      const party = await find();
      // The page may have been open for hours.
      const now = await inspect(net, token, spenders);
      if (now.ways.length > 0) throw new Error(`Somebody can make more ${code} now`);
      if (report.complete && !now.complete) throw new Error(FORGOTTEN);
      const [before, pot] = [potIn(known), potIn(now)];
      known = now;
      tellPot();
      if (pot === undefined) throw new Error(behind(now, need()).replace(/\.$/, ''));
      if (pot !== before) {
        throw new Error(
          'The buyers would rely on another pot now, see above. Press again if that is fine',
        );
      }
      const seller = party(
        `You leave ${pretty(terms.units)} ${code} with the contract, for whoever pays ${pretty(terms.price)} XLM. ` +
          `For ${timeInWords(terms.time)} ${pretty(terms.kept)} of these stay back, and pot ${pot} with ` +
          `${pretty(now.pots[pot]!.xlm)} XLM stands behind it. You can take all back as long as nobody has bought.`,
      );
      const offer = offerUnits(net, token, { seller: seller.address, pot, ...terms });
      const answer = await net.call(seller, offer);
      if (!answer.ok) throw new Error(whyNot(answer));
      goTo(saleAt(Number(answer.value)));
    } catch (error) {
      place.replaceChildren(el('ul', { className: 'log' }, sorry(error, 'Nothing was sold.')));
      free();
    }
  };
  form.onsubmit = (event) => {
    event.preventDefault();
    void sell(async () => {
      const address = await wallet.connect(net, tell);
      return (what) => ({ address, keys: [], ask: askIn(place, net, what, tell) });
    });
  };
  byPage.onclick = () =>
    void sell(async () => {
      const key = Keypair.fromSecret(holder!);
      return () => ({ address: key.publicKey(), keys: [key] });
    });
  return el('div', {}, form, place);
}

/** Which pot the buyers rely on, and why not on a larger one. */
function behind(report: Report, need: Need): string {
  const { pots, supply, time } = report;
  const judged = judgeAll(report, need);
  const chosen = potFor(pots, supply, time, need.time, need.most);
  if (chosen === undefined) {
    const main = mainFlaw(judged);
    return `${main ? explain(main, report) : 'There is no pot'}. A warranty needs one that stays for longer.`;
  }
  const { xlm, ends } = pots[chosen]!;
  const larger = judged.flatMap(({ number, pot, flaw }) =>
    flaw && pot.state === 'open' && pot.xlm > xlm
      ? [`${explain({ number, pot, flaw }, report)}. `]
      : [],
  );
  const so = larger.length > 0 ? 'So the buyers' : 'The buyers';
  return `${larger.join('')}${so} rely on pot ${chosen}, with ${pretty(xlm)} XLM. It ends on ${dayAt(ends)}, so nobody can buy after ${dayAt(ends - need.time)}.`;
}
