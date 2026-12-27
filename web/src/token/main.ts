/** The page of one token: who can still make more of it, and how much money says that nobody can. */

import type { Asset } from '@stellar/stellar-sdk';
import { called } from '../../../src/census.ts';
import { countsToday, inPots } from '../../../src/money.ts';
import type { Net } from '../../../src/network.ts';
import { type Pot, stands } from '../../../src/pot.ts';
import { NoSuchToken, type Report, byContract, inspect } from '../../../src/report.ts';
import { issuerOf, parseAddress, parseToken } from '../../../src/token.ts';
import { addressOf, asked, netOf } from '../nets.ts';
import { $, away, el, reading, rewrite, row } from '../parts.ts';
import { REPO } from '../places.ts';
import { bet } from './backer.ts';
import { actionFor } from './claim.ts';
import { decisionRow } from './decision.ts';
import { leaksRow, listRow, makeRow, searchRow } from './lobby.ts';
import { type Job, finish, interrupted, order } from './locksmith.ts';
import { type Look, paint, say, show } from './photo.ts';
import { keysRow, potRow, supplyRow, tokenRow } from './register.ts';
import { sellerFor } from './seller.ts';
import { shareRow } from './share.ts';

const register = $('#register');

const { text, network, spenders, ...wish } = asked();
let { days } = wish;
if (text) void open();
else lobby();

function lobby(): void {
  show({ ajar: true, neon: 'vacancy' });
  say('Who has a key to your token?');
  register.replaceChildren(searchRow('Which one'), listRow(), makeRow(), leaksRow());
}

async function open(): Promise<void> {
  show({ lit: false });
  say('One moment.');
  register.replaceChildren(
    row('Token', el('ol', { className: 'log' }, reading('Reading the ledger'))),
  );
  let token: Asset;
  let suspects: string[];
  try {
    token = parseToken(text);
    suspects = spenders.map(parseAddress);
  } catch (error) {
    return nothing('That is no token.', error);
  }
  paint(called(token));
  try {
    await read(await netOf(token, network), token, suspects);
  } catch (error) {
    if (error instanceof NoSuchToken) nothing('There is no such room.', error);
    else nothing('Nobody could look.', error, () => void open());
  }
}

/** That nobody could look must not sound like "there is nothing". `again` tries it once more. */
function nothing(words: string, error: unknown, again?: () => void, done?: HTMLElement): void {
  say(words);
  const button = el('button', { className: 'arrow', type: 'button' }, 'Look again');
  if (again) button.onclick = again;
  rewrite(
    register,
    ...(done ? [done] : []),
    row(
      'Sorry',
      el('p', { className: 'lead' }, `${(error as Error).message}.`),
      ...(again ? [el('p', { className: 'choices' }, button)] : []),
    ),
    searchRow('Another'),
    makeRow(),
  );
}

/** Reads all there is about a token, and writes it down, below what somebody has just `done`. */
async function read(net: Net, token: Asset, suspects: string[], done?: HTMLElement): Promise<void> {
  const report = await inspect(net, token, suspects);
  // Whoever reloads the page or sends its address to somebody asks for exactly this again.
  const remember = () =>
    history.replaceState(null, '', addressOf(token, net.network.name, suspects, days));
  remember();
  let look = lookOf(report);
  const job: Job = {
    net,
    token,
    spenders: suspects,
    report,
    again: (done) =>
      void read(net, token, suspects, done).catch((error) =>
        nothing('Nobody could look.', error, () => job.again(done), done),
      ),
    tell: (step) => {
      // The picture follows the work: the door shuts, the money comes, the last light goes on.
      if (step === 'swap') look = { ...look, ajar: false };
      if (step === 'pot') look = { ...look, money: true };
      if (step === 'lock') look = { ...look, neon: 'no vacancy' };
      show(look);
    },
  };
  show(look);
  const words = headlineOf(report);
  say(words);
  document.title = `${words} Dudkey`;
  $('#serial').replaceChildren(
    el('b', {}, `No. ${report.ledger.toLocaleString('en').replaceAll(',', ' ')}`),
    ` ledger of ${net.network.name}`,
  );
  const lookFor = (spender: string) => read(net, token, [...new Set([...suspects, spender])]);
  let share = shareRow(report, days, suspects);
  const choose = (chosen: number) => {
    days = chosen;
    remember();
    const next = shareRow(report, days, suspects);
    share.replaceWith(next);
    share = next;
  };
  const seller = sellerFor(job);
  const plan = interrupted(job);
  rewrite(
    register,
    ...(done ? [done] : []),
    // Whoever has left a lock halfway has come back for that.
    ...(plan ? [row('Go on', finish(job, plan))] : []),
    tokenRow(net, report),
    supplyRow(report),
    keysRow(net, report, lookFor, suspects),
    potRow(net, report, actionFor(job)),
    ...(plan ? [] : [turnRow(job)]),
    ...(seller ? [row('Sell some', seller)] : []),
    decisionRow(job, days, choose),
    share,
    searchRow('Another'),
  );
  if (done) {
    // As far up as the page goes, and down again only if the row would be below the window.
    scrollTo({ top: 0 });
    done.scrollIntoView({ block: 'nearest' });
  }
}

function headlineOf(report: Report): string {
  const { token, verdict, ways, supply, trustlines } = report;
  const code = called(token);
  if (supply === 0n && trustlines === 0) return `Nobody has any ${code} yet.`;
  const good = countsToday(report);
  const pays = (who: string, pots: Pot[]) =>
    `We found no key to ${code}. ${who} pays ${inPots(pots)} to whoever has one.`;
  switch (verdict) {
    case 'sealed': {
      const issuer = issuerOf(parseToken(token));
      return pays(
        'Its issuer',
        good.filter(({ funder }) => funder === issuer),
      );
    }
    case 'backed':
      return pays('Somebody', good);
    case 'locked':
      return `We found no key to ${code}.`;
    case 'unsure':
      return `We found no key to ${code} so far.`;
    case 'leaking':
      return `${code} is locked. ${byContract(ways) ? 'A contract can make more' : 'More can be made'}.`;
    case 'open':
      return `More ${code} can be made.`;
    case 'broken':
      return `${code} broke its promise.`;
  }
}

function lookOf({ ways, pots, time }: Report): Look {
  const shut = ways.length === 0;
  return {
    ajar: !shut,
    money: pots.some((pot) => stands(pot, time)),
    neon: shut ? 'no vacancy' : 'vacancy',
  };
}

/** What a visitor can do about it. */
function turnRow(job: Job): HTMLElement {
  const { report, net } = job;
  const { ways, verdict } = report;
  const has = (kind: string) => ways.some(({ way }) => way === kind);
  if (has('sign')) {
    if (report.network === 'mainnet') {
      return row(
        'Lock it',
        el('p', {}, 'The seal works on testnet only, until somebody has audited the contract. '),
        el(
          'p',
          { className: 'small' },
          'It is for tokens with a fixed supply. Others are meant to grow, like a stablecoin.',
        ),
        el(
          'p',
          { className: 'choices' },
          el('a', { className: 'arrow', href: './' }, 'Try it there'),
        ),
      );
    }
    if (has('admin')) {
      return row(
        'Lock it',
        el(
          'p',
          {},
          'The issuer alone cannot seal this, as long as another contract or account may make more.',
        ),
      );
    }
    return row('Lock it', order(job));
  }
  if (verdict === 'sealed' || verdict === 'backed') {
    return row(
      'Your turn',
      el(
        'p',
        {},
        'Do you know another way in? Make the smallest piece more, 0.0000001, in front of ',
        away(net.link('contract', net.network.pot!), 'the contract'),
        ', and the pot is yours.',
      ),
      el(
        'p',
        { className: 'small' },
        'There is no button for it here, because this page has found no way. Whoever has the key or ',
        'the allowance tells it to the command line, and that shows it to the contract: ',
        away(`${REPO}#claim`, 'npm run dudkey claim'),
        '.',
      ),
      // The money that is there may be on a promise that somebody finds too wide or too short.
      el('details', {}, el('summary', {}, 'Or put money of your own on it'), bet(job)),
    );
  }
  if (ways.length === 0) {
    if (report.network === 'testnet') return row('Back it', bet(job));
    return row(
      'Back it',
      el(
        'p',
        {},
        'Anybody could put money on this: an exchange that lists it, a pool that lends against ',
        'it, its own community. Pots are on testnet only, until somebody has audited the contract.',
      ),
    );
  }
  return row(
    'Too late',
    el('p', {}, 'The issuer is locked, so it cannot take back what it left open. '),
    el(
      'ul',
      {},
      ...(has('offer') ? [el('li', {}, 'The offer ends when somebody has bought all of it.')] : []),
      ...(has('allowance') ? [el('li', {}, 'The allowance ends by itself.')] : []),
      ...(has('admin')
        ? [el('li', {}, 'Who else may make more is up to the one that may do it now.')]
        : []),
      ...(has('reopen')
        ? [el('li', {}, 'Whoever has the old key can open the account again, and then seal it.')]
        : []),
    ),
  );
}
