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

/** What the desk makes of 1,000 ROOM and these rules, and why. */
async function next(
  rules: Pick<Demand, 'days' | 'xlm'>,
  ...ledger: Parameters<typeof about>
): Promise<ReturnType<typeof nextStep>> {
  const report = await about(...ledger);
  return nextStep({ ...decide(report, { ...rules, loot: 0n }), report }, pretty);
}
const step = async (...given: Parameters<typeof next>) => (await next(...given)).action;

suite('a listing desk that asks Dudkey', () => {
  test('offers a token with enough money behind it', async () => {
    assert.equal(await step(SMALL, HUNDRED), 'Offer it with a warranty');
  });

  test('says which pot a buyer would rely on, because the rules count all of them', async () => {
    const pots = [{ xlm: '30' }, { xlm: '40', funder: SOMEBODY }, { xlm: '500', days: 10 }];
    const { action, why } = await next(SMALL, pots);
    assert.equal(action, 'Offer it with a warranty');
    assert.ok(why.some((one: string) => one.startsWith('70 XLM in 2 pots say so')));
    assert.equal(why.at(-1), 'A warranty would rely on pot 1, with 40 XLM');
  });

  test('talks to an issuer whose promise was false before, whoever has paid since', async () => {
    const broken = { xlm: '100', state: 'Broken' as const };
    const alone = await next(SMALL, [broken]);
    assert.equal(alone.action, 'Send it to a person');
    assert.deepEqual(alone.why, [
      'Somebody has shown the promise of its issuer false',
      'Somebody has won the 100 XLM of pot 0 with a proof',
    ]);
    const { action, why } = await next(SMALL, [broken, { xlm: '50', funder: SOMEBODY }]);
    assert.equal(action, 'Send it to a person');
    assert.equal(why[0], 'Somebody has shown a promise of this issuer false before');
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
    for (const name of ['SEALED', 'BYBOOK', 'OPENED']) {
      const token = run.tokens.find((one) => one.startsWith(`${name}:`))!;
      assert.ok(desk.includes(`'${token}'`), `desk.js has another ${name} than evidence/`);
    }
  });
});
