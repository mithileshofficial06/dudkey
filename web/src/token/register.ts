/** The sheet on the right: what the ledger says about a token, row by row. */

import { pretty } from '../../../src/amount.ts';
import { called, promiseInWords, takenFor } from '../../../src/census.ts';
import type { Way } from '../../../src/find.ts';
import { type Judged, countsToday, inPots, judgeAll } from '../../../src/money.ts';
import type { Answer, Net } from '../../../src/network.ts';
import { type Pot, mostFor, potContract, stands } from '../../../src/pot.ts';
import type { Report } from '../../../src/report.ts';
import { shorten } from '../../../src/shorten.ts';
import { issuerOf, parseAddress, parseToken } from '../../../src/token.ts';
import { away, el, hold, rounded } from '../parts.ts';
import { receiptAt } from '../places.ts';
import * as icons from './icons.ts';

type Child = string | Node;

/** Ledgers close every five seconds or so. */
const LEDGERS_IN_A_DAY = 17_280;
/** More lines than this do not help anybody. */
const MANY = 6;

export function row(label: string, ...content: Child[]): HTMLElement {
  return el('section', { className: 'row' }, el('h2', {}, label), el('div', {}, ...content));
}

export const day = (time: number) =>
  new Date(time * 1000).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

const codeOf = ({ token }: Report) => called(token);
const small = (...children: Child[]) => el('p', { className: 'small' }, ...children);

/** What somebody has just done here. It stands above what there is now. */
export const doneRow = (words: string, ...more: Child[]): HTMLElement =>
  row('Done', el('p', { className: 'lead' }, words), ...more);

/** The same for one transaction, which has a receipt. */
export const paidRow = (words: string, { hash }: Answer, then = ''): HTMLElement =>
  doneRow(words, small(then, ...(hash ? [away(receiptAt(hash), 'The receipt')] : []), '.'));

export function tokenRow(net: Net, report: Report): HTMLElement {
  const token = parseToken(report.token);
  const [code, issuer] = [token.getCode(), issuerOf(token)];
  // Both ends of an address can be imitated, and a phone shows no title.
  const link = away(net.link('asset', report.token.replace(':', '-')), issuer);
  link.className = 'whole';
  const other = takenFor(report.token, report.namesake);
  return row(
    'Token',
    stamp(report),
    el('p', { className: 'code' }, code),
    small(`Made on ${report.network} by `, link),
    ...(other ? [careful(`This is not the ${other}.`)] : []),
    // New money must not look like a clean start.
    ...(report.breaches > 0 && report.verdict !== 'broken'
      ? [careful('Its issuer has broken a promise before. Look at what was taken from its pots.')]
      : []),
    small(
      `Anybody can call a token ${code}, so compare who made it, to the last letter. `,
      'This page says who can make more of it, not what it is worth.',
    ),
  );
}

/** Most people only look at the name. A token with the same name is not linked, it may be no better. */
const careful = (words: string) => el('p', { className: 'lead careful' }, words);

export function supplyRow(report: Report): HTMLElement {
  const { supply, limit, trustlines, promised } = report;
  return row(
    'There are',
    el('p', { className: 'amount' }, pretty(supply), ' ', el('span', {}, codeOf(report))),
    small(
      trustlines === 1
        ? 'One account is set up to hold it.'
        : `${trustlines.toLocaleString('en')} accounts are set up to hold it. Some of them may hold none.`,
    ),
    ...(limit !== undefined && limit > supply
      ? [el('p', {}, `There can be ${pretty(limit)} at most, with all that is still open.`)]
      : []),
    ...(promised ? [el('p', {}, promiseInWords(promised, report))] : []),
  );
}

/** `ask` looks again, for somebody who may have an old allowance. `asked` are those of before. */
export function keysRow(
  net: Net,
  report: Report,
  ask: (spender: string) => Promise<void>,
  asked: string[],
): HTMLElement {
  const { ways, complete, allowancesSince, ledger } = report;
  const items = ways.slice(0, MANY).map((way) => describe(net, report, way, ledger));
  const rest = ways.length - items.length;
  const content: Child[] = [];
  if (items.length > 0) content.push(el('ul', { className: 'keys' }, ...items));
  else {
    content.push(
      el('p', { className: 'lead' }, complete ? 'We found no key.' : 'We found no key so far.'),
      small(
        'We looked at the signers, at who the token\u2019s contract obeys, at all open offers and at ',
        complete ? 'every allowance.' : 'the allowances of the last days.',
      ),
    );
  }
  if (rest > 0) content.push(small(`And ${rest} more of the same kind.`));
  for (const address of asked) {
    if (ways.some((way) => way.way === 'allowance' && way.spender === address)) continue;
    content.push(small(`${shorten(address)} has no allowance.`));
  }
  if (!complete) content.push(doubt(allowancesSince, ask));
  return row('Keys out', ...content);
}

/**
 * It counts what the list below counts. Several signers are one way. The green one is only for
 * a token where we could look everywhere, and whose issuer has kept its word.
 */
function stamp({ ways, complete, verdict }: Report): HTMLElement {
  const [kind, words] =
    ways.length > 0
      ? ['', ways.length === 1 ? '1 way in' : `${ways.length} ways in`]
      : verdict === 'broken'
        ? ['', 'Promise broken']
        : complete
          ? [' good', 'No key found']
          : [' open', 'Partly checked'];
  return el('p', { className: `stamp${kind}` }, words);
}

function describe(net: Net, report: Report, way: Way, ledger: number): HTMLElement {
  const code = codeOf(report);
  const locked = report.ways.every((one) => one.way !== 'sign');
  const account = (address: string) => {
    const kind = address.startsWith('C') ? 'contract' : 'account';
    const link = away(net.link(kind, address), shorten(address));
    link.title = address;
    return link;
  };
  const item = (icon: Node, title: Child[], ...text: Child[]) =>
    el('li', {}, icon, el('div', {}, el('p', { className: 'lead' }, ...title), small(...text)));

  switch (way.way) {
    case 'sign': {
      const { signers } = way;
      const [first] = signers as [(typeof signers)[number]];
      const one = first.key === issuerOf(parseToken(report.token));
      const title =
        signers.length > 1
          ? `${signers.length} signers count for the issuer`
          : one
            ? 'The issuer\u2019s own key works'
            : 'One key still counts for the issuer';
      const { need } = way;
      const each = signers.every(({ weight }) => weight >= need);
      const same = signers.every(({ weight }) => weight === first.weight);
      const enough = Math.ceil(need / first.weight);
      const rule =
        signers.length === 1
          ? `Whoever has it can make any amount of ${code}, at any time. `
          : each
            ? `Each of these keys alone can make any amount of ${code}, at any time. `
            : same
              ? `${enough} of these keys together can make any amount of ${code}, at any time. `
              : `Keys with a weight of ${need} together can make any amount of ${code}, at any time. `;
      const who = signers
        .slice(0, MANY)
        .flatMap(({ key, kind, weight }, at) => [
          at === 0 ? 'Weight ' : ', ',
          `${weight}: `,
          kind === 'key' ? account(key) : kind,
        ]);
      const more = signers.length > MANY ? ` and ${signers.length - MANY} more` : '';
      return item(icons.key(first.key, 'round'), [title], rule, ...who, `${more}.`);
    }
    case 'reopen':
      return item(
        icons.key(issuerOf(parseToken(report.token)), 'round'),
        ['The deleted issuer can come back'],
        'Its account is gone, but not for good. Whoever has the old key can pay for the account ',
        'again, and then the key works as it did before.',
      );
    case 'admin':
      return item(
        icons.key(way.who, 'square'),
        ['The contract obeys ', account(way.who)],
        `The token\u2019s contract makes new ${code} when this one says so, and not the issuer. `,
        way.who.startsWith('C') ? 'What it allows is up to its own code.' : 'It is an account.',
      );
    case 'offer': {
      const price = `${way.price.replace(/\.?0+$/, '')} ${called(way.wants)}`;
      return item(
        icons.coin(),
        [`${rounded(way.amount)} more are for sale`],
        locked ? 'This offer was open when the issuer was locked, and it still sells. ' : '',
        `It makes new ${code} for whoever pays `,
        away(`${net.network.explorer}/offer/${way.id}`, `${price} each`),
        '.',
      );
    }
    case 'allowance': {
      const days = Math.max(1, Math.round((way.until - ledger) / LEDGERS_IN_A_DAY));
      return item(
        icons.key(way.spender, 'clover'),
        [account(way.spender), ` may make ${rounded(way.amount)} more`],
        'The issuer allowed it once. ',
        locked ? 'The lock did not take that back. ' : '',
        `It ends in about ${days === 1 ? 'a day' : `${days} days`}.`,
      );
    }
  }
}

/** The network keeps no list of allowances, so somebody has to know whom to ask about. */
function doubt(since: number, ask: (spender: string) => Promise<void>): HTMLElement {
  const input = el('input', {
    name: 'spender',
    placeholder: 'G... or C...',
    autocomplete: 'off',
    spellcheck: false,
  });
  const button = el('button', { className: 'arrow quiet', type: 'submit' }, 'Look');
  const said = el('p', { className: 'small', role: 'status' });
  const form = el(
    'form',
    { className: 'doubt' },
    el(
      'label',
      {},
      `An allowance from before ledger ${since.toLocaleString('en')} is on no list. `,
      'If somebody may have one, look for the address:',
      el('span', { className: 'line' }, input, button),
    ),
    said,
  );
  form.onsubmit = async (event) => {
    event.preventDefault();
    const free = hold(button);
    said.textContent = 'One moment.';
    try {
      await ask(parseAddress(input.value));
    } catch (error) {
      said.textContent = `${(error as Error).message}.`;
      free();
    }
  };
  return form;
}

/** `act` puts a button below a pot, if somebody can do something with it now. */
export function potRow(
  net: Net,
  report: Report,
  act: (pot: Pot, number: number) => Node | undefined,
): HTMLElement {
  if (report.network === 'mainnet') {
    return row(
      'In the pot',
      el('p', { className: 'lead' }, 'Nothing yet.'),
      small('The pot is only on testnet, until somebody has audited the contract.'),
    );
  }
  const pots = judgeAll(report);
  if (pots.length === 0) {
    const words =
      report.potContract === 'wiped'
        ? 'Testnet was reset, and all pots are gone with everything else that was on it.'
        : 'Nobody has put any money on it that no more will be made.';
    return row('In the pot', el('p', { className: 'lead' }, 'Nothing.'), small(words));
  }
  const issuer = issuerOf(parseToken(report.token));
  // What the issuer itself bet comes first, money that is still there before the rest, and then
  // the larger pot.
  const rank = (pot: Pot) => (pot.funder === issuer ? 0 : 2) + (stands(pot, report.time) ? 0 : 1);
  const sorted = pots.sort((a, b) => rank(a.pot) - rank(b.pot) || Number(b.pot.xlm - a.pot.xlm));
  const all = sorted.map((one) => {
    const action = act(one.pot, one.number);
    return el(
      'div',
      { className: 'pot' },
      ...told(net, report, one, one.pot.funder === issuer),
      ...(action ? [action] : []),
    );
  });
  const good = countsToday(report);
  const rest = all.slice(MANY);
  return row(
    'In the pot',
    ...(good.length > 1
      ? [small(`${inPots(good)} count today. Each pot is won on its own, with its own proof.`)]
      : []),
    ...all.slice(0, MANY),
    ...(rest.length > 0 ? [el('details', {}, el('summary', {}, more(rest.length)), ...rest)] : []),
  );
}

const more = (pots: number) => (pots === 1 ? 'One more pot' : `${pots} more pots`);

function told(net: Net, report: Report, { pot, number }: Judged, own: boolean): Child[] {
  const code = codeOf(report);
  const amount = [`${pretty(pot.xlm)} XLM `, el('span', {}, `pot ${number}`)];
  const promise = `never more than ${pretty(pot.most)} ${code}`;
  const by = own ? 'The issuer bet it' : `${shorten(pot.funder)}, who is not the issuer, bet it`;
  if (pot.broken) {
    const { finder, how, at } = pot.broken;
    const link = away(net.link('account', finder), shorten(finder));
    return [
      el('p', { className: 'amount taken' }, ...amount),
      small(`Taken on ${day(at)} by `, link, `, ${HOW[how]}. The promise was: ${promise}.`),
    ];
  }
  if (pot.state === 'refunded') {
    return [
      el('p', { className: 'amount taken' }, ...amount),
      small(`Went back after ${day(pot.ends)}. Nobody had shown that there are more.`),
    ];
  }
  const contract = away(net.link('contract', potContract(net)), 'the pot contract');
  const { supply } = report;
  const but =
    pot.most < supply
      ? ` There are ${pretty(supply)} already, so this money does not count.`
      : pot.most > mostFor(supply)
        ? ` That leaves room for ${pretty(pot.most - supply)} more than there are.`
        : '';
  return [
    el('p', { className: 'amount' }, ...amount),
    stands(pot, report.time)
      ? small(
          `${by} on this: ${promise}.${but} Whoever shows `,
          contract,
          ` a way to make more takes it all, even if it is only 0.0000001. It stays until ${day(pot.ends)} at least.`,
        )
      : small(
          `${by} on this: ${promise}.${but} Since ${day(pot.ends)} it can go back at any `,
          'time, and it does not count any more. Until it goes back, a proof still wins it.',
        ),
  ];
}

const HOW = {
  issuer: 'who still had a key of the issuer',
  allowance: 'who still had an allowance',
  admin: 'who showed that the contract obeys another one',
  holders: 'who showed holders with more than that',
};
