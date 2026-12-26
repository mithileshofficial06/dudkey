/**
 * The example in examples/listing-desk: one token, and three things that a listing desk does with
 * it, because its own rules or the line to the network are different.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { suite, test } from 'node:test';
import run from '../evidence/testnet-run.json' with { type: 'json' };
import { nextStep } from '../examples/listing-desk/next-step.js';
import { pretty, toUnits } from '../src/amount.ts';
import { type Demand, decide } from '../src/decide.ts';
import { SOMEBODY, about } from './pretend.ts';

/** 100 XLM behind the promise of a locked issuer, unless a test says something else. */
const HUNDRED = [{ xlm: '100', days: 365 }];
const SMALL = { days: 30, xlm: toUnits('50') };
const MAIN = { days: 90, xlm: toUnits('1000') };

/** What the desk does with 1,000 ROOM and these rules. */
async function step(
  rules: Pick<Demand, 'days' | 'xlm'>,
  ...ledger: Parameters<typeof about>
): Promise<string> {
  const report = await about(...ledger);
  return nextStep({ ...decide(report, { ...rules, loot: 0n }), report }, pretty).action;
}

suite('a listing desk that asks Dudkey', () => {
  test('offers a token with enough money behind it', async () => {
    assert.equal(await step(SMALL, HUNDRED), 'Offer it with a warranty');
  });

  test('asks for the rest if its own rules want more', async () => {
    assert.equal(await step(MAIN, HUNDRED), 'Ask for 900 XLM more behind it');
    // The money is there, but it may leave too soon to count.
    const soon = [{ xlm: '100', days: 10 }];
    assert.equal(await step(SMALL, soon), 'Ask for 50 XLM more behind it');
  });

  test('takes no answer for no answer', () => {
    assert.equal(nextStep(undefined, pretty).action, 'Send it to a person');
  });

  test('does not decide if we could not look everywhere', async () => {
    const unsure = await step(SMALL, HUNDRED, (room) => (room.young = false));
    assert.equal(unsure, 'Send it to a person');
  });

  test('turns down what can still grow, however much money is on it', async () => {
    const open = await step(SMALL, HUNDRED, (room) => room.signers.set(SOMEBODY, 1));
    assert.equal(open, 'Turn it down');
  });

  test('asks for the tokens of the last recorded run, by their issuers', () => {
    const desk = readFileSync(new URL('../examples/listing-desk/desk.js', import.meta.url), 'utf8');
    for (const name of ['SEALED', 'BYBOOK']) {
      const token = run.tokens.find((one) => one.startsWith(`${name}:`))!;
      assert.ok(desk.includes(`'${token}'`), `desk.js has another ${name} than evidence/`);
    }
  });
});
