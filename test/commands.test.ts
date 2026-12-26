/** What the command line looks at right before somebody pays, whatever they have answered before. */

import assert from 'node:assert/strict';
import { beforeEach, suite, test } from 'node:test';
import { toUnits } from '../src/amount.ts';
import { accept } from '../src/commands/ask.ts';
import { flags } from '../src/commands/options.ts';
import { stillGood } from '../src/commands/sell.ts';
import type { Findings } from '../src/find.ts';
import { DAY } from '../src/plan.ts';
import { Pretend, SOMEBODY } from './pretend.ts';

beforeEach(() => Object.assign(flags, { yes: false, unsure: false }));

suite('a look that was not complete', () => {
  const findings = { complete: false, allowancesSince: 5_000 } as Findings;

  test('is not covered by a yes to everything', async () => {
    flags.yes = true;
    await assert.rejects(accept(findings), /before ledger 5,000 may still be alive.*--unsure/s);
  });
  test('is no obstacle for somebody who says that they know', async () => {
    flags.unsure = true;
    await accept(findings);
  });
  test('is no question if it was complete', () => accept({ ...findings, complete: true }));
});

suite('while somebody thinks about a sale', () => {
  const need = { time: 30 * DAY, most: toUnits('1000') };
  /** A locked token with one good pot, and what happens to it in the meantime. */
  const then = async (change: (room: Pretend) => void) => {
    const room = new Pretend();
    room.signers.set(room.issuer, 0);
    room.pots.push({
      funder: SOMEBODY,
      refund_to: SOMEBODY,
      most: toUnits('1000'),
      xlm: toUnits('100'),
      ends: BigInt(room.time + 90 * DAY),
    });
    change(room);
    await room.run(() => stillGood(room.net, room.token, 0, need));
  };

  test('nothing may happen', () => then(() => {}));
  test('somebody can take the pot', async () => {
    const taken = (room: Pretend) => {
      const breach = { by: SOMEBODY, how: ['Issuer'], at: BigInt(room.time) };
      room.pots[0]!.state = ['Broken', breach];
    };
    await assert.rejects(
      then(taken),
      /in the meantime\. Somebody has won the 100 XLM.*Nothing was/,
    );
  });
  test('a key can come back', async () => {
    const back = (room: Pretend) => room.signers.set(SOMEBODY, 1);
    await assert.rejects(then(back), /Somebody can make more now\. Nothing was paid or sold/);
  });
  test('the time can run out', async () => {
    const late = (room: Pretend) => (room.time += 61 * DAY);
    await assert.rejects(then(late), /in the meantime.*Nothing was paid or sold/);
  });
});
