/** The page of one token: who can still make more of it, and how much money says that nobody can. */

import type { Asset } from '@stellar/stellar-sdk';
import { money } from '../../../src/badge.ts';
import type { Net } from '../../../src/network.ts';
import { type Report, inspect, stands } from '../../../src/report.ts';
import { parseToken } from '../../../src/token.ts';
import { asked, netOf } from '../nets.ts';
import { $, away, el, waiting } from '../parts.ts';
import { actionFor } from './claim.ts';
import { leaksRow, makeRow, searchRow } from './lobby.ts';
import { type Job, finish, interrupted, order } from './locksmith.ts';
import { type Look, paint, say, show } from './photo.ts';
import { keysRow, potRow, row, supplyRow, tokenRow } from './register.ts';
import { shareRow } from './share.ts';

const register = $('#register');
const REPO = 'https://github.com/mithileshofficial06/dudkey';

const { text, testnet } = asked();
if (text) void open();
else lobby();

function lobby(): void {
  show({ ajar: true, neon: 'vacancy' });
  say('Who has a key to your token?');
  register.replaceChildren(searchRow('Which one'), makeRow(), leaksRow());
}

async function open(): Promise<void> {
  show({ lit: false });
  say('One moment.');
  register.replaceChildren(
    row('Token', el('ol', { className: 'log' }, waiting('Reading the ledger'))),
  );
  try {
    const token = parseToken(text);
    paint(token.getCode());
    await read(await netOf(token, testnet), token);
  } catch (error) {
    say('There is no such room.');
    register.replaceChildren(
      row('Sorry', el('p', { className: 'lead' }, `${(error as Error).message}.`)),
      searchRow('Another'),
      makeRow(),
    );
  }
}

/** Reads all there is about a token, and writes it down. */
async function read(net: Net, token: Asset, spenders: string[] = []): Promise<void> {
  const report = await inspect(net, token, spenders);
  let look = lookOf(report);
  const job: Job = {
    net,
    token,
    report,
    again: () => void read(net, token).catch(() => location.reload()),
    tell: (step) => {
      // The picture follows the work: the door shuts, the money comes, the last light goes on.
      if (step === 'swap') look = { ...look, ajar: false };
      if (step === 'pot') look = { ...look, money: true };
      if (step === 'lock') look = { ...look, neon: 'no vacancy' };
      show(look);
      if (step === 'check') job.again();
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
  const lookFor = (spender: string) => read(net, token, [...spenders, spender]);
  register.replaceChildren(
    tokenRow(net, report),
    supplyRow(net, report),
    keysRow(net, report, lookFor, spenders),
    potRow(net, report, actionFor(job)),
    turnRow(job),
    shareRow(report, testnet),
    searchRow('Another'),
  );
}

function headlineOf({ token, verdict, pots, supply, trustlines }: Report): string {
  const code = token.split(':')[0]!;
  if (supply === 0n && trustlines === 0) return `Nobody has any ${code} yet.`;
  switch (verdict) {
    case 'sealed':
      return `No more ${code} can be made. ${money(pots, token)} XLM say so.`;
    case 'locked':
      return `We found no key to ${code}.`;
    case 'leaking':
      return `${code} is locked. More can be made.`;
    case 'open':
      return `More ${code} can be made.`;
    case 'broken':
      return `${code} broke its promise.`;
  }
}

function lookOf({ verdict, pots }: Report): Look {
  const shut = verdict === 'sealed' || verdict === 'locked';
  return {
    ajar: !shut,
    money: pots.some((pot) => stands(pot)),
    neon: shut ? 'no vacancy' : 'vacancy',
  };
}

/** What a visitor can do about it. */
function turnRow(job: Job): HTMLElement {
  const { report, token, net } = job;
  const { ways, verdict } = report;
  const has = (kind: string) => ways.some(({ way }) => way === kind);
  const plan = interrupted(job);
  if (plan) return row('Go on', finish(job, plan));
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
          'The issuer alone cannot seal this, as long as the contract obeys another one.',
        ),
      );
    }
    return row('Lock it', order(job));
  }
  if (verdict === 'sealed') {
    return row(
      'Your turn',
      el(
        'p',
        {},
        'Do you know another way in? Make one unit through it in front of ',
        away(net.link('contract', net.network.pot!), 'the contract'),
        ', and the pot is yours. ',
        away(`${REPO}#claim`, 'How that works'),
      ),
    );
  }
  if (ways.length === 0) {
    return row(
      'Too late',
      el(
        'p',
        {},
        `The issuer of ${token.getCode()} could have left money behind. That has to happen before `,
        'the last key is off, so now it cannot.',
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
        ? [el('li', {}, 'Who the contract obeys is up to the one that it obeys now.')]
        : []),
      ...(has('reopen')
        ? [el('li', {}, 'Whoever has the old key can open the account again, and then seal it.')]
        : []),
    ),
  );
}
