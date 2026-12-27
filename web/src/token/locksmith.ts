/** Seals a token on this page. Whoever holds the keys of the issuer signs once. */

import { Asset, Keypair, Operation, StrKey, type Transaction } from '@stellar/stellar-sdk';
import { fromUnits, pretty, toUnits } from '../../../src/amount.ts';
import { called } from '../../../src/census.ts';
import { siblings } from '../../../src/find.ts';
import { type Page, ifKnown } from '../../../src/horizon.ts';
import { type Answer, type Net, own } from '../../../src/network.ts';
import { type Plan, endOf, optionsOf } from '../../../src/plan.ts';
import { stands } from '../../../src/pot.ts';
import { type Receipt, readReceipt } from '../../../src/receipt.ts';
import type { Report } from '../../../src/report.ts';
import { must } from '../../../src/rooms.ts';
import {
  type Leftover,
  LockedAlready,
  type SealOptions,
  type Step,
  canReceive,
  isSwapped,
  missingXlm,
  ownsNothing,
  seal,
} from '../../../src/seal.ts';
import { shorten } from '../../../src/shorten.ts';
import { dayAt } from '../../../src/time.ts';
import { issuerOf } from '../../../src/token.ts';
import { newcomer, restorePot } from '../nets.ts';
import { away, el, hold, line, sorry, waiting } from '../parts.ts';
import { REPO, receiptAt } from '../places.ts';
import * as drawer from './drawer.ts';
import { doneRow } from './register.ts';
import { askIn } from './signing.ts';
import * as wallet from './wallet.ts';

export interface Job {
  net: Net;
  token: Asset;
  /** Addresses that somebody named, because they may have an old allowance. */
  spenders: string[];
  report: Report;
  /** Hears about each step, so that the picture can follow. */
  tell: (step: Step['step']) => void;
  /** Looks at the token again and starts over from there. What was just `done` stays on top. */
  again: (done?: HTMLElement) => void;
}

/** For a form that did not have to warn of old allowances when somebody has opened it. */
export const FORGOTTEN =
  'The network has forgotten the first days of this token since you came here, so an old allowance may be alive. Load this page again';

/** The tap of the testnet gives a little more than what is missing. */
const SPARE = 10_000_000n;

/** A seal that stopped after the old keys were off. Only the new key can finish it. */
export function interrupted({ net, token, report }: Job): Plan | undefined {
  const { plan } = drawer.look(net, token);
  const sign = report.ways.find((way) => way.way === 'sign');
  if (!plan || !sign) return undefined;
  const fresh = Keypair.fromSecret(plan.fresh).publicKey();
  return isSwapped(sign.signers, fresh) ? plan : undefined;
}

const SWAPPED = 'Old keys off, one new key on';
/** What the new key has ended. */
const CLEANED: Record<Leftover['way'], string> = {
  sign: 'Keys off that somebody had just added',
  allowance: 'Allowance taken back',
  offer: 'Offers cancelled',
};
const LOCKED = 'The new key turned itself off';
const inPot = (units: bigint) => `${pretty(units)} XLM in the pot`;
/** The same words for a step that we have only heard of from the network. */
function wordsFor({ contract, operations, moves }: Receipt): string {
  if (contract?.call === 'approve') return CLEANED.allowance;
  if (contract?.kind === 'pot') return inPot(toUnits(moves[0]!.amount));
  if (operations.includes('manage_sell_offer')) return CLEANED.offer;
  // To lock, it takes only itself off. To throw somebody out, it also makes sure of the old key.
  return operations.filter((one) => one === 'set_options').length > 1 ? CLEANED.sign : LOCKED;
}

const entry = ({ what, hash }: drawer.Done) => line(what, { ok: true, link: receiptAt(hash) });

/**
 * What a seal has done before it was interrupted, also if the page was closed before an answer came.
 * The network knows about that one. Nobody but the new key can sign for the issuer since, so what it
 * has sent after the last thing that we know of belongs to the seal too.
 */
async function doneSoFar(
  { net, token }: Job,
  { fresh }: Plan,
  done: drawer.Done[],
): Promise<drawer.Done[]> {
  const issuer = issuerOf(token);
  const { horizon } = net.network;
  const records = async <T>(question: string) =>
    (await ifKnown<Page<T>>(`${horizon}/${question}`))?._embedded.records ?? [];
  const latest = await records<{ hash: string; source_account: string }>(
    `accounts/${issuer}/transactions?order=desc&limit=50`,
  );
  const sent = latest.filter(({ source_account }) => source_account === issuer);
  if (done.length === 0) {
    const [last] = sent;
    if (!last) return [];
    // Horizon can be a little behind. Then this is an older one, and we do not show the wrong proof.
    const key = Keypair.fromSecret(fresh).publicKey();
    const steps = await records<{ signer_key?: string }>(
      `transactions/${last.hash}/operations?limit=200`,
    );
    const isSwap = steps.some(({ signer_key }) => signer_key === key);
    return isSwap ? [{ what: SWAPPED, hash: last.hash }] : [];
  }
  const known = sent.findIndex(({ hash }) => hash === done.at(-1)!.hash);
  const unheard = sent.slice(0, Math.max(0, known)).reverse();
  const told = unheard.map(async ({ hash }) => ({
    what: wordsFor(await readReceipt(net, hash)),
    hash,
  }));
  return [...done, ...(await Promise.all(told))];
}

/** Goes on with a seal that was interrupted. Nobody has to sign any more. */
export function finish(job: Job, plan: Plan): HTMLElement {
  const { net, token, report } = job;
  // The money stays until the day that was agreed on, unless that is over by now.
  const ends = endOf(plan.days, report.time, plan);
  const isPaid = report.pots.some(
    (pot) => pot.funder === issuerOf(token) && stands(pot, report.time),
  );
  // Somebody may have made some more in the last moments before the old keys went off.
  const unsure = plan.most ? BigInt(plan.most) < report.supply : mayMissSome(report);
  const most = howMany(token, report.supply);
  // The seal can stop because somebody made more in the last moment. So the number is here again.
  const promised = plan.most && !unsure ? BigInt(plan.most) : report.supply;
  const said = el('ul', { className: 'log' });
  const past = el('div', {});
  let { done = [] } = drawer.look(net, token);
  let working = false;
  // Without that list one can go on just as well.
  void doneSoFar(job, plan, done)
    .then((all) => {
      if (working || all.length === 0) return;
      done = all;
      drawer.put(net, token, { done });
      const list = el('ol', { className: 'log' }, ...done.map(entry));
      past.replaceChildren(el('p', {}, 'Done so far:'), list);
    })
    .catch(() => {});
  const form = el(
    'form',
    { className: 'terms', noValidate: true },
    el(
      'p',
      {},
      'Locking was interrupted here. The old keys are off, and only this browser has the new one. ',
      ...(isPaid
        ? ['The money is in the pot already. What is left is to turn off that last key.']
        : [
            `Next ${pretty(BigInt(plan.xlm))} XLM go into the pot. They stay until ${dayAt(ends)}, and `,
            'if nobody wins them they go back to ',
            el('span', { className: 'whole' }, plan.refundTo),
            '. Then the last key goes off.',
          ]),
    ),
    past,
    ...(unsure
      ? []
      : [
          el(
            'p',
            {},
            `The promise is: never more than ${pretty(promised)} ${called(token)}. If you did not `,
            'expect that many, somebody else has made some. Look who has them first.',
          ),
        ]),
    ...(unsure
      ? [el('p', {}, 'Look at the number again. If it is too low, you lose the pot.'), most.label]
      : []),
    said,
    el('button', { className: 'arrow', type: 'submit' }, 'Finish it'),
  );
  form.onsubmit = (event) => {
    event.preventDefault();
    const begin = async () => {
      const wanted: Plan = {
        ...plan,
        ends,
        spenders: [...new Set([...plan.spenders, ...job.spenders])],
        ...(unsure && { most: String(unitsIn(most.input)) }),
      };
      working = true;
      drawer.put(net, token, { plan: wanted });
      await work(job, wanted, { keys: [] }, form, done);
    };
    drawer.alone(net, token, begin).catch((error) => said.replaceChildren(sorry(error, '')));
  };
  return el('div', {}, form);
}

/** Contracts may own units that nobody has touched for so long that nobody counts them. */
export const mayMissSome = ({ hasContract, young }: Report) => hasContract && !young;

export const howMany = (token: Asset, units: bigint) =>
  field(`How many ${called(token)} there are in all`, {
    value: fromUnits(units),
    inputMode: 'decimal',
  });

export const unitsIn = ({ value }: HTMLInputElement) => toUnits(value.replaceAll(',', ''));

/** For how many days the money stays. */
export function stay({ value }: HTMLInputElement): number {
  const days = Number(value);
  if (Number.isInteger(days) && days >= 1 && days <= 3650) return days;
  throw new Error('The money has to stay for a number of days');
}

/** Asks for the terms, then does the work. */
export function order(job: Job): HTMLElement {
  const { net, token, report } = job;
  const [code, letters] = [called(token), token.getCode()];
  const issuer = issuerOf(token);
  const { master, home, plan } = drawer.look(net, token);
  const unsure = mayMissSome(report);

  const xlm = field('XLM behind the promise', { value: '100', inputMode: 'decimal' });
  const days = field('Days that it stays there', { value: '365', inputMode: 'numeric' });
  const refund = field('Who gets it back if nobody wins it', {
    value: plan?.refundTo ?? home ?? '',
    placeholder: 'G...',
  });
  const most = howMany(token, plan?.most ? BigInt(plan.most) : report.supply);
  const sure = field(`Type ${letters} to go on`, {});
  const byPage = el('input', { type: 'radio', name: 'who', checked: true });
  const byWallet = el('input', { type: 'radio', name: 'who' });
  // Nobody can sign before we know what else this locks.
  const button = el('button', { className: 'arrow', type: 'submit', disabled: true }, 'One moment');
  const others = el('li', { role: 'status' }, 'Looking for other tokens of this issuer.');
  const deed = el('ul');
  /** The clock that the day in the deed goes by. The page may be open for longer than a day. */
  let { time } = report;
  /** Says what this will do, with what stands in the form right now. */
  const draw = () => {
    const to = refund.input.value.trim();
    const home = StrKey.isValidEd25519PublicKey(to) ? shorten(to) : 'the account above';
    let pot = 'The money for the pot';
    let until = 'the day above';
    try {
      pot = `${pretty(unitsIn(xlm.input))} XLM`;
      until = dayAt(endOf(stay(days.input), time));
    } catch {
      // Somebody is still typing. The form says what is wrong once they want to go on.
    }
    deed.replaceChildren(
      el(
        'li',
        {},
        `Every key of ${issuer} is off, for good. Nobody makes more ${code}, not even you.`,
      ),
      others,
      el(
        'li',
        {},
        `${pot} of the issuer goes into a pot until ${until}. Whoever can still make more ${code} `,
        `takes it. If nobody does, it goes to ${home}.`,
      ),
      el(
        'li',
        {},
        `All its other XLM goes to ${home} at once. The network wants 1 XLM to stay with an account, `,
        'and nobody can ever use that again.',
      ),
      el('li', {}, 'The fees are about 0.15 XLM.'),
    );
  };
  const place = el('div', { className: 'place' });
  const form = el(
    'form',
    { className: 'terms', noValidate: true },
    el(
      'p',
      {},
      'The issuer signs once. That turns every old key off and a new one on, which this page ',
      'has just made. It clears out what is left over, puts the money in the pot and turns ',
      'itself off. ',
      el('b', {}, 'Nobody can undo this, not even you.'),
    ),
    el(
      'p',
      { className: 'small' },
      'Until it is done, the new key lies in this browser only. If it stops half way, come back ',
      'to this page. Whoever clears the data of this page before that can never finish it.',
    ),
    ...(report.complete
      ? []
      : [
          el(
            'p',
            { className: 'small' },
            `We cannot see allowances from before ledger ${report.allowancesSince.toLocaleString('en')}. `,
            'If one is still alive, whoever has it can make more after the lock, and take the pot. ',
            'If you know who may have one, look for that address above first.',
          ),
        ]),
    ...(report.approves
      ? [
          el(
            'p',
            { className: 'small' },
            `Nobody can hold ${code} before its issuer has said yes. After the lock nobody can `,
            'say it any more, so there will never be a new holder.',
          ),
        ]
      : []),
    el('div', { className: 'pair' }, xlm.label, days.label),
    refund.label,
    ...(unsure
      ? [
          most.label,
          el(
            'p',
            { className: 'small' },
            'The public count leaves out what contracts own once nobody has touched it for ',
            'months. If you promise less than there is, you lose the pot.',
          ),
        ]
      : []),
    ...(master
      ? [
          el(
            'fieldset',
            {},
            el('legend', {}, 'Who signs'),
            el('label', {}, byPage, 'This page. It made the token and has the key'),
            el('label', {}, byWallet, 'My wallet. The page hands it a key to the token first'),
          ),
        ]
      : []),
    el('div', { className: 'deed' }, el('p', {}, 'This is what gets signed, on testnet:'), deed),
    el(
      'p',
      { className: 'small' },
      `Will you need more ${code} one day? Then do not lock it. `,
      away(`${REPO}#what-was-there-before-and-when-to-take-that`, 'What others do in that case'),
    ),
    sure.label,
    button,
  );
  form.oninput = draw;
  draw();
  const lookAround = async () => {
    try {
      const codes = await siblings(net, token);
      others.textContent =
        codes.length === 0
          ? 'This issuer has made no other token.'
          : `The same issuer made ${codes.join(', ')}. This locks ` +
            `${codes.length === 1 ? 'it' : `all ${codes.length} of them`} too, but what may still ` +
            'make more there stays open, and no pot stands behind it.';
      button.textContent = 'Lock it for good';
      button.disabled = false;
    } catch (error) {
      const again = el('button', { className: 'plain', type: 'button' }, 'Look again');
      again.onclick = () => void lookAround();
      others.replaceChildren(
        `We do not know yet what else this would lock. ${(error as Error).message}. `,
        again,
      );
    }
  };
  void lookAround();

  /** Reads the form. Nothing has happened yet when it says no. */
  const terms = async (): Promise<Plan> => {
    const refundTo = refund.input.value.trim();
    const stays = stay(days.input);
    const money = String(unitsIn(xlm.input));
    if (sure.input.value.trim() !== letters) throw new Error(`Type ${letters} to go on`);
    if (!StrKey.isValidEd25519PublicKey(refundTo)) {
      throw new Error('The money needs an account to go back to');
    }
    await canReceive(net, issuer, refundTo);
    await ownsNothing(net, issuer);
    const now = await net.now();
    const [ends, shown] = [now.time, time].map((from) => endOf(stays, from)) as [number, number];
    if (dayAt(ends) !== dayAt(shown)) {
      ({ time } = now);
      draw();
      throw new Error(
        `The day has changed since you opened this. The money would stay until ${dayAt(ends)} now. Press again if that is fine`,
      );
    }
    return {
      // A new key that was made for this token before may be in use already, also one that
      // another tab has made since.
      fresh: drawer.look(net, token).plan?.fresh ?? Keypair.random().secret(),
      refundTo,
      xlm: money,
      days: stays,
      ends,
      ...(unsure && { most: String(unitsIn(most.input)) }),
      spenders: job.spenders,
    };
  };

  const begin = async () => {
    const wanted = await terms();
    const missing = await missingXlm(net, issuer, report.ways, BigInt(wanted.xlm));
    if (missing > 0n) {
      place.replaceChildren(tap(job, missing, () => form.requestSubmit()));
      return;
    }
    const signs: Pick<SealOptions, 'keys' | 'ask'> = { keys: [] };
    if (master && byPage.checked) signs.keys = [Keypair.fromSecret(master)];
    else signs.ask = askIn(place, net, whatFor(report));
    if (master && byWallet.checked) {
      const said = el('p', { className: 'small', role: 'status' });
      place.replaceChildren(said);
      await handOver(job, Keypair.fromSecret(master), (what) => (said.textContent = what));
    }
    // From here on the new key must not get lost, so it is kept before anybody signs.
    drawer.put(net, token, { plan: wanted, done: undefined });
    await work(job, wanted, signs, form);
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    const free = hold(
      ...[button, xlm.input, days.input, refund.input, most.input, sure.input, byPage, byWallet],
    );
    place.replaceChildren();
    try {
      await drawer.alone(net, token, begin);
    } catch (error) {
      place.replaceChildren(el('ul', { className: 'log' }, sorry(error, '')));
    } finally {
      free();
    }
  };
  return el('div', {}, form, place);
}

/** Runs the seal, and writes down in place of `before` what happens, after what was `done` before. */
async function work(
  job: Job,
  plan: Plan,
  signs: Pick<SealOptions, 'keys' | 'ask'>,
  before: HTMLElement,
  done: drawer.Done[] = [],
): Promise<void> {
  const { net, token, report, tell, again } = job;
  const log = el('ol', { className: 'log', ariaLive: 'polite' }, ...done.map(entry));
  log.append(waiting('Looking for keys'));
  const next = (what: string) => (log.querySelector('.waits > span')!.textContent = what);
  const write = (what: string, { hash }: Answer) => {
    // Somebody who comes back later finds it in the drawer.
    done.push({ what, hash: hash! });
    drawer.put(net, token, { done });
    log.lastElementChild!.before(entry(done.at(-1)!));
  };
  before.hidden = true;
  before.after(log);
  // The form was long, and without it the window would show something else.
  log.scrollIntoView({ block: 'center' });
  let { complete } = report;
  const isLocked = () => {
    // It opens nothing any more.
    drawer.put(net, token, { plan: undefined, done: undefined });
    const code = called(token);
    const words = complete
      ? `${code} is locked for good. Nobody can undo that, not even you.`
      : `Every key of the issuer is off for good. But an old allowance may still be alive, and then somebody can make more ${code}.`;
    again(doneRow(words, log));
  };
  const ask =
    signs.ask &&
    (async (transaction: Transaction, again?: boolean) => {
      await signs.ask!(transaction, again);
      next('Changing the lock');
    });
  const warn = (event: Event) => event.preventDefault();
  addEventListener('beforeunload', warn);
  try {
    await restorePot(
      net,
      () => newcomer(net),
      () => next('Putting the pot contract back after a reset of testnet'),
    );
    for await (const step of seal(net, token, { ...optionsOf(plan), ...signs, ask })) {
      if (step.step === 'find') next(signs.ask ? 'Waiting for the issuer' : 'Changing the lock');
      if (step.step === 'swap') {
        const offers = step.closed.length > 0 ? ', offers cancelled' : '';
        write(`${SWAPPED}${offers}`, step.answer);
        next('Clearing out what is left');
      }
      if (step.step === 'clean') {
        step.answers.forEach((answer, at) => {
          write(CLEANED[step.closed[at]!.way], answer);
        });
        next('Putting the money in the pot');
      }
      if (step.step === 'pot') {
        write(inPot(BigInt(plan.xlm)), step.answer);
        next('Turning the last key off');
      }
      if (step.step === 'lock') {
        write(LOCKED, step.answer);
        next('Looking again');
      }
      if (step.step === 'check') {
        ({ complete } = step.findings);
        const words = complete ? 'No key left' : 'No key found. An old allowance may be missing';
        log.lastElementChild!.replaceWith(line(words, { ok: true }));
      }
      tell(step.step);
    }
    isLocked();
  } catch (error) {
    // Another tab was faster, or the page was closed just before the last step was on the ledger.
    if (error instanceof LockedAlready && done.length > 0) {
      const all = await doneSoFar(job, plan, done).catch(() => done);
      log.replaceChildren(...all.map(entry));
      return isLocked();
    }
    const button = el('button', { className: 'arrow', type: 'button' }, 'Go on');
    button.onclick = () => again();
    log.lastElementChild!.replaceWith(sorry(error, ''));
    log.after(el('p', { className: 'choices' }, button));
  } finally {
    removeEventListener('beforeunload', warn);
  }
}

/** The issuer pays for the pot. On testnet it can get the XLM from the tap. */
function tap({ net, token }: Job, missing: bigint, then: () => void): HTMLElement {
  const said = el(
    'p',
    {},
    `The issuer needs ${fromUnits(missing)} more XLM for the pot and the fees.`,
  );
  const button = el('button', { className: 'arrow', type: 'button' }, 'Add free test money');
  button.onclick = async () => {
    const free = hold(button);
    try {
      const giver = await newcomer(net);
      const amount = fromUnits(missing + SPARE);
      const to = { destination: issuerOf(token), asset: Asset.native(), amount };
      must('The tap', await net.send(giver, [Operation.payment(to)]));
      then();
    } catch (error) {
      said.textContent = `${(error as Error).message}.`;
      free();
    }
  };
  return el('div', {}, said, el('p', { className: 'choices' }, button));
}

/** Makes the visitor's wallet a signer of a test token, so that it can try the seal. */
async function handOver(
  { net, token }: Job,
  master: Keypair,
  tell: (what: string) => void,
): Promise<void> {
  const address = await wallet.connect(net, tell);
  const account = await net.account(issuerOf(token));
  if (account?.signers.some(({ key }) => key === address)) return;
  const signer = { ed25519PublicKey: address, weight: 1 };
  must('A key for the wallet', await net.send(own(master), [Operation.setOptions({ signer })]));
}

/** What the people who sign should know. */
function whatFor({ ways }: Report): string {
  const offers = ways.filter(({ way }) => way === 'offer').length;
  const gone = offers > 0 ? `, cancels ${offers === 1 ? 'its offer' : `${offers} offers`}` : '';
  return `One transaction for the issuer to sign. It turns off every key of the issuer${gone} and turns on a new one, which only this page has.`;
}

export function field(text: string, props: Partial<HTMLInputElement>) {
  const input = el('input', { type: 'text', autocomplete: 'off', spellcheck: false, ...props });
  return { input, label: el('label', {}, text, input) };
}
