/** Takes a pot whose promise is false, and sends one back whose time is over. */

import { pretty } from '../../../src/amount.ts';
import { inWords } from '../../../src/find.ts';
import type { Answer, Party } from '../../../src/network.ts';
import { type Pot, claimPot, refundPot, stands } from '../../../src/pot.ts';
import { investigate } from '../../../src/proof.ts';
import { must } from '../../../src/rooms.ts';
import { issuerOf } from '../../../src/token.ts';
import { newcomer } from '../nets.ts';
import { el } from '../parts.ts';
import type { Job } from './locksmith.ts';
import { askIn } from './signing.ts';
import * as wallet from './wallet.ts';

/** What somebody can do with a pot now. Nothing, as long as its promise holds. */
export function actionFor(job: Job) {
  return (pot: Pot, number: number): Node | undefined => {
    if (pot.state !== 'open') return undefined;
    const { ways, supply, time } = job.report;
    if (ways.length > 0 || supply > pot.most) return take(job, pot, number);
    return stands(pot, time) ? undefined : giveBack(job, number);
  };
}

function take(job: Job, pot: Pot, number: number): HTMLElement {
  const { net, token, report } = job;
  const code = token.getCode();
  const prize = `the ${pretty(pot.xlm)} XLM of pot ${number}`;
  const tooMany = report.supply > pot.most;
  // What everybody can see needs no key. The wallet only says where the money goes.
  const seen = tooMany || report.ways.some(({ way }) => way === 'admin');
  const what = tooMany
    ? `There are more ${code} than this promise allows for`
    : `The contract of ${code} obeys somebody else`;
  const words = seen
    ? `${what}, and everybody can see that. Whoever shows it first gets ${prize}. You sign nothing.`
    : `If you have one of these keys, show it to the contract and get ${prize}. You sign once.`;
  const name = seen ? 'Send it to my wallet' : 'Take it with my wallet';
  return button(job, words, name, async (place) => {
    const address = await wallet.connect(net);
    // The money needs an account to go to.
    if (!(await net.account(address))) await net.fund(address);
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
    );
    const sender = async (): Promise<Party> => {
      if (proof.by === 'issuer') return { address: issuerOf(token), keys: [], ask };
      if (proof.by === 'allowance') return { address, keys: [], ask };
      return newcomer(net); // Nobody has to sign for what everybody can see.
    };
    return net.call(await sender(), claimPot(net, token, number, address, proof));
  });
}

function giveBack(job: Job, number: number): HTMLElement {
  const { net, token } = job;
  return button(job, 'Anybody can send it home now.', 'Send it back', async () =>
    net.call(await newcomer(net), refundPot(net, token, number)),
  );
}

/** One thing to do, and what became of it. */
function button(
  { again }: Job,
  words: string,
  name: string,
  act: (place: HTMLElement) => Promise<Answer>,
): HTMLElement {
  const said = el('p', { className: 'small', role: 'status' });
  const place = el('div', { className: 'place' });
  const press = el('button', { className: 'arrow quiet', type: 'button' }, name);
  press.onclick = async () => {
    press.disabled = true;
    said.textContent = 'One moment.';
    try {
      must('Refused', await act(place));
      again();
    } catch (error) {
      said.textContent = `${(error as Error).message}.`;
      press.disabled = false;
    }
  };
  return el('div', {}, el('p', { className: 'choices' }, words, press), place, said);
}
