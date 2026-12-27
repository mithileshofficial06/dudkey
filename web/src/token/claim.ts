/** Takes a pot whose promise is false, and sends one back whose time is over. */

import { pretty } from '../../../src/amount.ts';
import { called } from '../../../src/census.ts';
import { inWords } from '../../../src/find.ts';
import type { Answer, Party } from '../../../src/network.ts';
import { type Pot, claimPot, refundPot, stands } from '../../../src/pot.ts';
import { investigate } from '../../../src/proof.ts';
import { shorten } from '../../../src/shorten.ts';
import { issuerOf } from '../../../src/token.ts';
import { whyNot } from '../../../src/warranty.ts';
import { newcomer } from '../nets.ts';
import { el, hold, trouble } from '../parts.ts';
import type { Job } from './locksmith.ts';
import { paidRow } from './register.ts';
import { askIn } from './signing.ts';
import * as wallet from './wallet.ts';

/** What somebody can do with a pot now. Nothing, as long as its promise holds. */
export function actionFor(job: Job) {
  return (pot: Pot, number: number): Node | undefined => {
    if (pot.state !== 'open') return undefined;
    const { ways, supply, time } = job.report;
    if (ways.length > 0 || supply > pot.most) return take(job, pot, number);
    return stands(pot, time) ? undefined : giveBack(job, pot, number);
  };
}

function take(job: Job, pot: Pot, number: number): HTMLElement {
  const { net, token, report } = job;
  const code = called(token);
  const prize = `the ${pretty(pot.xlm)} XLM of pot ${number}`;
  const tooMany = report.supply > pot.most;
  // What everybody can see needs no key. The wallet only says where the money goes. But if it has
  // a key of its own, that is the shorter proof, and it has to sign for that one.
  const seen = tooMany || report.ways.some(({ way }) => way === 'admin');
  const what = tooMany
    ? `There are more ${code} than this promise allows for`
    : `The contract of ${code} obeys somebody else`;
  const signs =
    tooMany && report.ways.length > 0
      ? 'Your wallet asks for a signature only if it has one of these keys.'
      : 'You sign nothing.';
  const words = seen
    ? `${what}, and everybody can see that. Whoever shows it first gets ${prize}. ${signs}`
    : `If you have one of these keys, show it to the contract and get ${prize}. You sign once.`;
  const name = seen ? 'Send it to my wallet' : 'Take it with my wallet';
  const done = `T${prize.slice(1)} are yours.`;
  return button(job, words, name, done, async (place, tell) => {
    const address = await wallet.withMoney(net, tell);
    const { ways, against } = await investigate(net, token, [address]);
    const found = await against(pot);
    if ('why' in found) {
      const offer = ways.find(({ way }) => way === 'offer');
      const hint = offer ? `. But ${inWords(offer)}. Take some, then try again` : '';
      throw new Error(`This wallet has no key to ${code}. ${found.why}${hint}`);
    }
    const { proof } = found;
    const ask = askIn(
      place,
      net,
      `One transaction: it makes the smallest piece more, 0.0000001, and you get ${prize}.`,
      tell,
    );
    const sender = async (): Promise<Party> => {
      if (proof.by === 'issuer') return { address: issuerOf(token), keys: [], ask };
      if (proof.by === 'allowance') return { address, keys: [], ask };
      return newcomer(net); // Nobody has to sign for what everybody can see.
    };
    return net.call(await sender(), claimPot(net, token, number, address, proof));
  });
}

function giveBack(job: Job, pot: Pot, number: number): HTMLElement {
  const { net, token } = job;
  const done = `The ${pretty(pot.xlm)} XLM of pot ${number} went back to ${shorten(pot.refundTo)}.`;
  return button(job, 'Anybody can send it home now.', 'Send it back', done, async () =>
    net.call(await newcomer(net), refundPot(net, token, number)),
  );
}

/** One thing to do, and what became of it. `done` says so if it worked. */
function button(
  { again }: Job,
  words: string,
  name: string,
  done: string,
  act: (place: HTMLElement, tell: (what: string) => void) => Promise<Answer>,
): HTMLElement {
  const said = el('p', { className: 'small', role: 'status' });
  const place = el('div', { className: 'place' });
  const press = el('button', { className: 'arrow quiet', type: 'button' }, name);
  press.onclick = async () => {
    const free = hold(press);
    said.textContent = 'One moment.';
    try {
      const answer = await act(place, (what) => (said.textContent = what));
      if (!answer.ok) throw new Error(whyNot(answer));
      again(paidRow(done, answer));
    } catch (error) {
      said.replaceChildren(...trouble(error));
      free();
    }
  };
  return el('div', {}, el('p', { className: 'choices' }, words, press), place, said);
}
