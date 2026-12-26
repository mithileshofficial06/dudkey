/**
 * What three kinds of check say about the same tokens: one that looks at the issuer, one that looks
 * at the admin of the token's contract as well, and Dudkey. All of them see the same made-up
 * ledger, and we know what is true on it. The result is the table in docs/comparison.md.
 *
 *     WRITE=1 node --test test/compare.test.ts     writes that table again
 */

import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { suite, test } from 'node:test';
import type { Way } from '../src/find.ts';
import type { Report } from '../src/report.ts';
import { type Pretend, SOMEBODY, about } from './pretend.ts';

type Answer = 'yes' | 'no' | 'unsure';

/** Does each of them say that no more can be made? */
const CHECKS: [string, (report: Report) => Answer][] = [
  ['Issuer', ({ ways }) => seen(ways, ['sign'])],
  ['Issuer and admin', ({ ways }) => seen(ways, ['sign', 'admin'])],
  ['Dudkey', ({ ways, complete }) => (ways.length > 0 ? 'no' : complete ? 'yes' : 'unsure')],
];

/** The others see as well as we do, but only where they look. An account that is gone tells nothing. */
function seen(ways: Way[], looksAt: Way['way'][]): Answer {
  if (ways.some(({ way }) => way === 'reopen')) return 'unsure';
  return ways.some(({ way }) => looksAt.includes(way)) ? 'no' : 'yes';
}

interface Case {
  what: string;
  /** Whether it is true that no more can be made. */
  closed: boolean;
  change: (room: Pretend) => void;
}
const allow = (room: Pretend) => room.allowances.set(SOMEBODY, 5_000_000n);
const CASES: Case[] = [
  { what: 'Locked, and nothing is left', closed: true, change: () => {} },
  {
    what: 'Not locked, because its issuer wants to make more later',
    closed: false,
    change: (room) => room.signers.set(room.issuer, 1),
  },
  {
    what: 'The master key is off, and a second key still counts',
    closed: false,
    change: (room) => room.signers.set(SOMEBODY, 1),
  },
  {
    what: 'Locked, but the contract of the token obeys somebody else',
    closed: false,
    change: (room) => (room.admin = SOMEBODY),
  },
  {
    what: 'Locked, but an old offer of the issuer still sells',
    closed: false,
    change: (room) => room.offers.set('7', '500.0000000'),
  },
  { what: 'Locked, but an allowance from last week still works', closed: false, change: allow },
  {
    what: 'Locked, but an allowance still works that is older than what the network remembers',
    closed: false,
    change(room) {
      allow(room);
      room.forgetful = true;
      room.young = false;
    },
  },
  {
    what: 'An old token with a contract, and nobody has an allowance',
    closed: true,
    change: (room) => (room.young = false),
  },
  {
    what: 'The issuer was deleted, and its old key can open it again',
    closed: false,
    change: (room) => (room.gone = true),
  },
];

const PAGE = new URL('../docs/comparison.md', import.meta.url);
const [START, END] = ['<!-- table -->\n', '<!-- /table -->'];

suite('three checks of the same tokens', async () => {
  const answers: Answer[][] = [];
  // One after the other: each of these ledgers takes the place of the network.
  for (const { change } of CASES) {
    const report = await about([], change);
    answers.push(CHECKS.map(([, check]) => check(report)));
  }
  const count = (at: number, wrong: (answer: Answer, closed: boolean) => boolean) =>
    answers.filter((row, n) => wrong(row[at]!, CASES[n]!.closed)).length;
  const sums = CHECKS.map(([name], at) => ({
    name,
    approved: count(at, (answer, closed) => answer === 'yes' && !closed),
    refused: count(at, (answer, closed) => answer === 'no' && closed),
    unsure: count(at, (answer) => answer === 'unsure'),
  }));

  test('Dudkey never says yes to one that can grow, and never no to one that cannot', () => {
    const { approved, refused } = sums.find(({ name }) => name === 'Dudkey')!;
    assert.deepEqual({ approved, refused }, { approved: 0, refused: 0 });
  });

  test('the table in docs/comparison.md is what they said', () => {
    const word = (answer: Answer, closed: boolean) => {
      if (answer === 'unsure') return 'cannot tell';
      return answer === (closed ? 'yes' : 'no') ? answer : `**${answer}**, wrong`;
    };
    const line = (cells: (string | number)[]) => `| ${cells.join(' | ')} |`;
    const total = (key: 'approved' | 'refused' | 'unsure') => sums.map((sum) => sum[key]);
    const table = [
      line(['Is it true that no more can be made?', 'Truth', ...CHECKS.map(([name]) => name)]),
      line(['---', '---', ...CHECKS.map(() => '---')]),
      ...answers.map((row, n) => {
        const { what, closed } = CASES[n]!;
        return line([what, closed ? 'yes' : 'no', ...row.map((answer) => word(answer, closed))]);
      }),
      line(['**Says yes, and it is false**', '', ...total('approved')]),
      line(['**Says no, and it is true**', '', ...total('refused')]),
      line(['**Cannot tell**', '', ...total('unsure')]),
    ].join('\n');
    const page = readFileSync(PAGE, 'utf8').replaceAll('\r\n', '\n');
    const [from, to] = [page.indexOf(START) + START.length, page.indexOf(END)];
    if (process.env.WRITE === '1') {
      writeFileSync(PAGE, `${page.slice(0, from)}\n${table}\n\n${page.slice(to)}`);
      return;
    }
    const cells = (text: string) =>
      text
        .trim()
        .split('\n')
        .map((row) => row.split('|').map((cell) => cell.trim().replace(/^-+$/, '-')));
    assert.deepEqual(cells(page.slice(from, to)), cells(table));
  });
});
