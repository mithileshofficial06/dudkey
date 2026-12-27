/** One transaction, told so that anybody can follow it: who got how much from whom, and why. */

import recordFile from '../../../evidence/receipts.json?url';
import { pretty, toUnits } from '../../../src/amount.ts';
import { called } from '../../../src/census.ts';
import type { Net } from '../../../src/network.ts';
import {
  type Move,
  NoSuchTransaction,
  type Receipt,
  inWords,
  isPool,
  mayLackMoves,
  parseHash,
  readReceipt,
  roleOf,
} from '../../../src/receipt.ts';
import { shorten } from '../../../src/shorten.ts';
import { momentAt } from '../../../src/time.ts';
import { TEST, mainnet } from '../nets.ts';
import { $, away, copied, el, reading, rewrite } from '../parts.ts';
import { tokenAt } from '../places.ts';
import { type Look, paint, say, show } from '../token/photo.ts';
import { row } from '../token/register.ts';

const register = $('#register');
const small = (...words: (string | Node)[]) => el('p', { className: 'small' }, ...words);

const query = new URLSearchParams(location.search);
const [text = ''] = query.keys();
if (text) void open();
else {
  show({ neon: 'no vacancy' });
  say('Who paid whom?');
  register.replaceChildren(searchRow('Which one'));
}

async function open(): Promise<void> {
  show({ lit: false });
  say('One moment.');
  register.replaceChildren(
    row('Receipt', el('ol', { className: 'log' }, reading('Reading the ledger'))),
  );
  try {
    const hash = parseHash(text);
    const net = query.has('mainnet') ? await mainnet() : TEST;
    const read = readReceipt(net, hash).catch(async (error: unknown) => {
      // What we wrote down is better than nothing, as long as it says that it is that.
      const kept = await recorded(hash);
      if (!kept) throw error;
      return { ...kept, gone: error instanceof NoSuchTransaction };
    });
    tell(net, await read);
  } catch (error) {
    const unknown = error instanceof NoSuchTransaction;
    say(unknown ? 'No such receipt.' : 'Nobody could look.');
    const again = el('button', { className: 'arrow', type: 'button' }, 'Look again');
    again.onclick = () => void open();
    rewrite(
      register,
      row(
        'Sorry',
        el('p', { className: 'lead' }, `${(error as Error).message}.`),
        ...(unknown
          ? [
              el(
                'p',
                {},
                'If it was sent only now, it may still arrive. That takes seconds, or a minute.',
              ),
            ]
          : []),
        el('p', { className: 'choices' }, again),
      ),
      searchRow('Another'),
    );
  }
}

/** One of those that we have read from the network and kept, see scripts/receipts.ts. */
async function recorded(hash: string): Promise<Receipt | undefined> {
  const { receipts }: { receipts: Receipt[] } = await (await fetch(recordFile)).json();
  return receipts.find(({ transaction }) => transaction === hash);
}

function tell(net: Net, receipt: Receipt & { gone?: boolean }): void {
  const { gone, ...facts } = receipt;
  const { title, words } = inWords(receipt);
  const { token, moves, fee, contract, ledger, transaction, network } = receipt;
  if (token) paint(token.split(':')[0]!);
  show(lookOf(receipt));
  say(title);
  document.title = `${title} Dudkey`;
  $('#serial').replaceChildren(
    el('b', {}, `No. ${ledger.toLocaleString('en').replaceAll(',', ' ')}`),
    ` ledger of ${network}`,
  );
  const about = [
    ...(token ? [el('a', { href: tokenAt(token, network) }, called(token))] : []),
    ...(receipt.pot === undefined ? [] : [`pot ${receipt.pot}`]),
    ...(receipt.sale === undefined ? [] : [`sale ${receipt.sale}`]),
  ].flatMap((part, at) => (at === 0 ? [part] : [', ', part]));
  register.replaceChildren(
    ...(gone === undefined
      ? []
      : [
          row(
            'Careful',
            el(
              'p',
              {},
              gone
                ? 'The network does not know this transaction any more. Testnet forgets everything a few times a year. '
                : 'The network gives no answer. ',
              'This is what we had read there and kept.',
            ),
          ),
        ]),
    row(
      'What it was',
      el('p', { className: 'lead' }, words),
      ...(about.length > 0 ? [small('It is about ', ...about, '.')] : []),
    ),
    row(
      'Who got what',
      ...(moves.length > 0
        ? moves.map((move) => moved(net, receipt, move))
        : mayLackMoves(receipt)
          ? []
          : [el('p', { className: 'lead' }, 'Nobody got anything.')]),
      ...(mayLackMoves(receipt)
        ? [
            el(
              'p',
              {},
              moves.length > 0 ? 'More may have moved' : 'Something may have moved',
              ' that we do not read. The link to stellar.expert below shows it.',
            ),
          ]
        : []),
      small(
        `The fee is not in here. It was ${fee.xlm} XLM, paid by `,
        address(net, receipt, fee.payer),
        '.',
      ),
    ),
    row(
      'On the ledger',
      el(
        'p',
        {},
        `${momentAt(Date.parse(receipt.time) / 1000)}, in ledger ${ledger.toLocaleString('en')} of ${network}.`,
      ),
      ...(contract
        ? [
            small(
              'It called ',
              el('b', {}, contract.call),
              ' of ',
              address(net, receipt, contract.address),
              ...answered(receipt),
            ),
          ]
        : []),
      el(
        'p',
        {},
        away(net.link('tx', transaction), 'The same at stellar.expert'),
        ', which is not ours',
      ),
      copied('The transaction', transaction),
      copied('Everybody who is in here, with the whole address', everybody(receipt)),
    ),
    row(
      'Take it along',
      copied('This receipt as data', JSON.stringify(facts, undefined, 2)),
      small(
        'You can read the same without us: ',
        away(
          `${net.network.horizon}/transactions/${transaction}/operations`,
          'what the network says',
        ),
        '.',
      ),
    ),
    searchRow('Another'),
  );
}

/** An explorer shows "false" here, and that looks as if something had gone wrong. */
function answered({ contract, held }: Receipt): string[] {
  if (contract?.call !== 'settle' || held === undefined) return ['.'];
  return [`, and that answered ${held}: the promise ${held ? 'had' : 'had not'} held.`];
}

function moved(net: Net, receipt: Receipt, { amount, asset, from, to }: Move): HTMLElement {
  const [, issuer] = asset.split(':');
  const made = from === undefined || from === issuer;
  return el(
    'div',
    { className: 'pot' },
    el('p', { className: 'amount' }, `${pretty(toUnits(amount))} `, el('span', {}, called(asset))),
    // Two tokens can have the same name. Of the one that this is about the page says enough above.
    ...(issuer && asset !== receipt.token
      ? [
          small(
            'This is the one that was made by ',
            el('a', { href: tokenAt(asset, receipt.network) }, shorten(issuer)),
            '.',
          ),
        ]
      : []),
    small(
      ...(made ? ['New, made'] : ['From ', address(net, receipt, from)]),
      ...(to === undefined || to === issuer
        ? [', and gone, because their issuer got them']
        : [made ? ' for ' : ' to ', address(net, receipt, to)]),
      '.',
    ),
  );
}

/** The short addresses are for reading. These are for taking along, also where nothing can hover. */
function everybody(receipt: Receipt): string {
  const { moves, fee, contract } = receipt;
  const all = [contract?.address, ...moves.flatMap(({ from, to }) => [from, to]), fee.payer];
  return [...new Set(all.filter((id) => id !== undefined))]
    .map((id) => {
      const role = roleOf(receipt, id);
      return role ? `${role}: ${id}` : id;
    })
    .join('\n');
}

/** Who it is, if we know that, with the address behind it. */
function address(net: Net, receipt: Receipt, id: string): HTMLElement {
  const kind = isPool(id) ? 'liquidity-pool' : id.startsWith('C') ? 'contract' : 'account';
  const link = away(net.link(kind, id), shorten(id));
  link.title = id;
  const role = roleOf(receipt, id);
  return role ? el('span', {}, `${role}, `, link) : link;
}

/** The motel shows how things stood after this. */
function lookOf({ ok, contract, held }: Receipt): Look {
  const call = contract?.kind === 'pot' ? contract.call : undefined;
  const broken = ok && (call === 'claim' || held === false);
  const empty = broken || (ok && call === 'refund');
  return { ajar: broken, money: !empty, neon: broken ? 'vacancy' : 'no vacancy' };
}

function searchRow(label: string): HTMLElement {
  const input = el('input', {
    name: 'transaction',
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
      'The number of a transaction on testnet, or a link to it in an explorer',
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
      location.search = parseHash(input.value);
    } catch (error) {
      said.textContent = `${(error as Error).message}.`;
    }
  };
  return row(label, form);
}
