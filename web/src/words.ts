/** Words that not everybody knows. Each can be opened where it stands, by pointer, finger or key. */

import { el } from './parts.ts';

const WORDS: Record<string, [title: string, text: string]> = {
  token: [
    'Token',
    'Points, tickets, coins, shares: something that somebody made on a public network. Others own them, send them and trade them.',
  ],
  stellar: [
    'Stellar',
    'A public ledger that many computers keep together. Anybody can read it, and nobody can rewrite it.',
  ],
  'test network': [
    'Test network',
    'A second Stellar for trying things out, also called testnet. The transactions are real. The money is free and worth nothing.',
  ],
  xlm: ['XLM', 'The money of Stellar. On the test network everybody gets some for free.'],
  issuer: [
    'Issuer',
    'The account that a token comes from. As long as somebody has a key to it, it can make any number of new ones.',
  ],
  'master key': [
    'Master key',
    'The first key to the account that a token comes from, the issuer. Whoever has it can make as much of the token as they like.',
  ],
  key: [
    'Key',
    'A long secret number that signs for an account. It can be copied, and every copy opens the same door.',
  ],
  'second signer': [
    'Second signer',
    'Another key that counts for the same account, for a colleague for example.',
  ],
  allowance: [
    'Allowance',
    'The issuer lets somebody else make a certain amount, until a certain day. Turning off the keys of the issuer does not take that back.',
  ],
  offer: [
    'Offer',
    'An order on the public market of the network. If the issuer sells its own token there, every sale makes new ones, also after the lock.',
  ],
  pot: [
    'Pot',
    'Money behind the promise that no more of a token will ever be made. A contract holds it. The first who shows it a way to make more takes it all.',
  ],
  contract: [
    'Contract',
    'A small program on the ledger. It keeps money and pays by rules that nobody can change, not even we.',
  ],
  warranty: [
    'Warranty',
    'A part of the price stays with a contract for a while. If somebody breaks the promise in that time, the buyer gets it back. If not, the seller does.',
  ],
  ledger: [
    'Ledger',
    'The public book of the network. Every transaction is in it for good. The links here open receipts. They say in plain words what the book has, and lead to the same on a website that is not ours, stellar.expert.',
  ],
  unit: [
    'Smallest piece',
    'A token can be split down to 0.0000001. One such piece too many is enough to break the promise.',
  ],
};

/** Text with [words] in it that can be opened. [two|words] shows the first and explains the second. */
export function rich(text: string): Node[] {
  return text.split(/(\[[^\]]+\][.,:]?)/).flatMap((part): Node[] => {
    const [, inside, after] = part.match(/^\[(.+)\](.?)$/) ?? [];
    if (!inside) return part ? [document.createTextNode(part)] : [];
    const [shown = '', word = shown] = inside.split('|');
    const button = wordOf(shown, word.toLowerCase());
    // A comma at the beginning of a line looks lost.
    return [after ? el('span', { className: 'whole' }, button, after) : button];
  });
}

function wordOf(shown: string, word: string): HTMLElement {
  const button = el('button', { className: 'word', type: 'button' }, shown);
  button.dataset.word = word;
  return button;
}

/** One note for all of them. It opens beside the word. */
export function explainWords(): void {
  const title = el('b', {});
  const text = el('span', {});
  const note = el('div', { className: 'note', id: 'note', popover: 'auto' }, title, text);
  document.body.append(note);
  let shown: HTMLElement | undefined;
  /** Opened by a pointer that only passes by. It closes when the pointer goes on. */
  let passing = false;
  let closed = 0;

  const open = (word: HTMLElement) => {
    const [name, words] = WORDS[word.dataset.word!] ?? [];
    if (!name || !words) return;
    if (note.matches(':popover-open')) note.hidePopover();
    title.textContent = name;
    text.textContent = words;
    shown = word;
    note.showPopover({ source: word });
    word.ariaExpanded = 'true';
    word.setAttribute('aria-describedby', note.id);
    place(note, word);
  };
  note.addEventListener('beforetoggle', ({ newState, timeStamp }) => {
    if (newState === 'open' || !shown) return;
    closed = timeStamp;
    shown.ariaExpanded = 'false';
    shown.removeAttribute('aria-describedby');
  });

  const wordAt = ({ target }: Event) => (target as Element).closest?.<HTMLElement>('.word');
  document.addEventListener('click', (event) => {
    const word = wordAt(event);
    if (!word) return;
    const again = word === shown && !passing;
    passing = false;
    if (again && note.matches(':popover-open')) note.hidePopover();
    // The browser closes a note when a finger or pointer comes down beside it.
    else if (!again || event.timeStamp - closed > 700) open(word);
  });
  document.addEventListener('pointerover', (event) => {
    const word = wordAt(event);
    if (event.pointerType !== 'mouse' || !word || note.matches(':popover-open')) return;
    passing = true;
    open(word);
  });
  document.addEventListener('pointerout', (event) => {
    if (!passing || wordAt(event) !== shown) return;
    passing = false;
    if (note.matches(':popover-open')) note.hidePopover();
  });
}

/** Above the sentence that the word is in, or below it, so that both can be read. */
function place(note: HTMLElement, word: HTMLElement): void {
  const [first] = word.getClientRects();
  if (!first) return;
  const { offsetWidth: wide, offsetHeight: high } = note;
  const around = (word.closest('p, dd, li') ?? word).getBoundingClientRect();
  const x = Math.min(Math.max(first.left - 14, 10), innerWidth - wide - 10);
  const places = [around.top - high - 9, around.bottom + 9, first.top - high - 9];
  const fits = places.find((top) => top > 8 && top + high < innerHeight - 8);
  note.style.left = `${x}px`;
  note.style.top = `${fits ?? first.bottom + 9}px`;
}
