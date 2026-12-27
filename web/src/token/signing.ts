/** Shows a transaction to the people who have to sign it, and waits until enough of them did. */

import type { Transaction } from '@stellar/stellar-sdk';
import { type Net, toHex } from '../../../src/network.ts';
import { Signatures } from '../../../src/signatures.ts';
import { shorten } from '../../../src/shorten.ts';
import { copied, el, hold } from '../parts.ts';
import * as wallet from './wallet.ts';

const ONCE_MORE =
  'Somebody else was faster at the same contract, so that one did not go through, and only its fee was paid. Please sign once more. ';
const SIGNED = 'Signed. The network needs about five seconds, and a minute or two if it is busy.';

/**
 * The panel appears in `place` each time somebody has to sign, and goes away afterwards. `tell`
 * writes down what is going on, and that is nothing while everything waits for a signature.
 */
export function askIn(
  place: HTMLElement,
  net: Net,
  what: string | ((transaction: Transaction) => string),
  tell: (what: string) => void = () => {},
) {
  return async (transaction: Transaction, again = false): Promise<void> => {
    const account = await net.account(transaction.source);
    if (!account) throw new Error('That account does not exist');
    const round = new Signatures(transaction, account);
    const words = typeof what === 'string' ? what : what(transaction);
    tell('');
    try {
      await collect(place, net, round, again ? `${ONCE_MORE}${words}` : words);
    } finally {
      place.replaceChildren();
    }
    tell(SIGNED);
  };
}

/** How often to look whether somebody has sent the transaction elsewhere. */
const LOOK_AGAIN = 4000;

function collect(place: HTMLElement, net: Net, round: Signatures, what: string): Promise<void> {
  let watch: ReturnType<typeof setInterval> | undefined;
  return new Promise<void>((done, stop) => {
    const said = el('p', { className: 'small', role: 'status' });
    const tell = () => {
      const by = round.signed.map(({ key }) => shorten(key)).join(', ');
      said.textContent =
        round.weight === 0
          ? `Needs ${round.need === 1 ? 'one signature' : `signatures of weight ${round.need}`}.`
          : `Signed by ${by}: ${round.weight} of ${round.need}.`;
    };
    /** Checks what came back. Says whether anything on it counted. */
    const take = (xdr: string): boolean => {
      try {
        round.take(xdr);
      } catch (error) {
        said.textContent = `${(error as Error).message}.`;
        return false;
      }
      tell();
      if (round.enough) done();
      return true;
    };

    const byWallet = el('button', { className: 'arrow', type: 'button' }, 'Sign with Varial');
    byWallet.onclick = async () => {
      const free = hold(byWallet);
      try {
        const address = await wallet.connect(net, (what) => (said.textContent = what));
        const keys = round.signers.map(({ key }) => key);
        if (!keys.includes(address)) {
          const others =
            keys.length > 3 ? `one of ${keys.length} others` : keys.map(shorten).join(' or ');
          throw new Error(`Your wallet shows ${shorten(address)}, but it takes ${others}`);
        }
        said.textContent = 'Look at your wallet. It shows what you would sign.';
        take(await wallet.sign(net, address, round.toXdr()));
      } catch (error) {
        said.textContent = `${(error as Error).message}.`;
      }
      free();
    };

    const elsewhere = el('button', { className: 'plain', type: 'button' }, 'Sign it elsewhere');
    const never = el('button', { className: 'plain', type: 'button' }, 'Do not sign');
    // Once somebody has taken it along, they can sign and send it without telling us.
    let isOut = false;
    never.onclick = async () => {
      if (!isOut) return stop(new Error('Nobody signed, so nothing was changed'));
      hold(byWallet, never);
      said.textContent = 'Looking whether somebody has sent it.';
      if (await net.landed(round.transaction).catch(() => false)) return done();
      const why =
        'We do not wait any longer. Whoever has it can still sign and send it for an hour';
      stop(Object.assign(new Error(why), { hash: toHex(round.transaction.hash()) }));
    };
    const buttons = el('p', { className: 'choices' }, byWallet, elsewhere, never);
    const panel = el('div', { className: 'signing' }, el('p', {}, what), buttons, said);

    elsewhere.onclick = () => {
      elsewhere.hidden = true;
      isOut = true;
      // Some of those places send what they sign. Then there is nothing to bring back.
      watch = setInterval(() => {
        net.landed(round.transaction).then(
          (landed) => landed && done(),
          () => {},
        );
      }, LOOK_AGAIN);
      const back = el('textarea', { rows: 3, spellcheck: false });
      back.oninput = () => {
        if (back.value.trim() && take(back.value)) back.value = '';
      };
      said.before(
        el(
          'p',
          { className: 'small' },
          'Any wallet that signs a transaction can do it, also one on a Ledger, or several ',
          'people one after the other. It is good for an hour. Keep this page open.',
        ),
        copied('Take this along and sign it', round.toXdr()),
        el('label', {}, 'Bring it back here', back),
      );
    };

    tell();
    place.replaceChildren(panel);
    byWallet.focus({ preventScroll: true });
    panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }).finally(() => clearInterval(watch));
}
