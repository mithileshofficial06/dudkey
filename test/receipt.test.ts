import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import evidence from '../evidence/receipts.json' with { type: 'json' };
import run from '../evidence/testnet-run.json' with { type: 'json' };
import { pretty, toUnits } from '../src/amount.ts';
import { payoutOf } from '../src/payout.ts';
import type { Pot } from '../src/pot.ts';
import { type Receipt, inWords, newUnits, parseHash } from '../src/receipt.ts';
import { ON_SALE } from '../src/rooms.ts';
import { standOf } from '../src/story.ts';
import type { Sale } from '../src/warranty.ts';

const receipts = evidence.receipts as Receipt[];
const byHash = new Map(receipts.map((receipt) => [receipt.transaction, receipt]));
const xlm = (units: bigint) => `${pretty(units)} XLM`;

suite('the receipts of the recorded run', () => {
  test('are there for each of its transactions, and none says something else', () => {
    for (const { what, hash } of [...run.steps, ...run.warranty.trades]) {
      assert.ok(byHash.get(hash)?.ok, `${what}: ${hash}`);
    }
    for (const { id, answers } of run.attacks) {
      for (const [name, answer] of Object.entries(answers)) {
        if (!('hash' in answer) || !answer.hash) continue;
        assert.equal(byHash.get(answer.hash)?.ok, answer.ok, `${name}, ${id}`);
      }
    }
    assert.equal(inWords(byHash.get(run.refund)!).title, '1 XLM went back.');
  });

  // The motel, the page with the payouts and the README all tell this story with these numbers.
  test('say who got paid when the promise of BYBOOK broke', () => {
    const { sales, pot } = payoutOf(receipts, 'BYBOOK');
    const all = (key: 'units' | 'price' | 'atOnce' | 'kept') =>
      sales.map((sale) => pretty(sale[key])).join(' ');
    assert.equal(all('units'), '10,000 10,000 10,000');
    assert.equal(all('price'), '50 50 50');
    assert.equal(all('atOnce'), '10 10 10');
    assert.equal(all('kept'), '40 40 40');
    assert.deepEqual(
      sales.map(({ held }) => held),
      [false, false, false],
    );
    // The bounty is other money. It goes to whoever had the proof, and never to a buyer.
    assert.equal(xlm(pot.xlm), '100 XLM');
    const claim = byHash.get(pot.won!.transaction)!;
    const finder = claim.moves.find(({ asset }) => asset === 'XLM')!;
    assert.equal(finder.amount, '100');
    assert.equal(newUnits(claim), 1n);
    for (const { settled } of sales) {
      assert.notEqual(byHash.get(settled)!.moves[0]!.to, finder.to);
    }
  });

  test('say who got paid when the promise of SEALED held', () => {
    const { sales, pot } = payoutOf(receipts, 'SEALED');
    assert.deepEqual(
      sales.map(({ price, kept, held }) => [xlm(price), xlm(kept), held]),
      [['50 XLM', '40 XLM', true]],
    );
    assert.equal(pot.won, undefined);
  });

  test('do not count a payment that nobody can show', () => {
    const settled = ({ contract, sale }: Receipt) => contract?.call === 'settle' && sale;
    const without = receipts.filter((receipt) => !settled(receipt));
    assert.throws(() => payoutOf(without, 'BYBOOK'), /Nobody knows how sale \d+ ended/);
    assert.throws(() => payoutOf(receipts, 'NOSUCH'), /do not say who bought NOSUCH/);
  });

  test('know how much more there was after an old offer', () => {
    const { answers } = run.attacks.find(({ id }) => id === 'old-offer')!;
    assert.equal(newUnits(byHash.get(answers.BYBOOK!.hash!)!), toUnits(ON_SALE));
  });

  test('say in a line what it was', () => {
    const title = (hash: string) => inWords(byHash.get(hash)!).title;
    const trade = (what: string) => run.warranty.trades.find((one) => one.what.startsWith(what))!;
    assert.equal(title(trade('BYBOOK: offered').hash), '10,000 BYBOOK are for sale.');
    assert.equal(title(trade('BYBOOK: bought').hash), '10,000 BYBOOK for 50 XLM.');
    assert.equal(title(trade('BYBOOK: the promise').hash), '40 XLM went back to the buyer.');
    assert.equal(title(trade('SEALED: the promise').hash), '40 XLM went to the seller.');
    assert.equal(title(run.steps[0]!.hash), '100 XLM went into a pot.');
    const refused = receipts.find(({ ok }) => !ok)!;
    assert.deepEqual([title(refused.transaction), refused.moves], ['Refused.', []]);
  });
});

suite('the number of a transaction', () => {
  const hash = run.refund;
  test('is found in a link to any explorer', () => {
    assert.equal(parseHash(`https://stellar.expert/explorer/testnet/tx/${hash}?x=1`), hash);
    assert.equal(parseHash(` ${hash.toUpperCase()} `), hash);
  });
  test('is not cut out of something longer', () => {
    assert.throws(() => parseHash(`${hash}0`), /has 64 letters and digits/);
    assert.throws(() => parseHash('28'), /has 64 letters and digits/);
  });
});

/** The same borders as in contracts/warranty/src/test.rs. */
suite('a sale with a warranty', () => {
  const until = 1_800_000_000;
  const bought = { buyer: 'G...', until } as Sale;
  const open = { state: 'open' } as Pot;
  const brokenAt = (at: number) => ({ state: 'broken', broken: { at } }) as Pot;

  test('waits for nobody as long as nobody has bought', () => {
    assert.equal(standOf({ ...bought, buyer: undefined } as Sale, open, until + 1), 'for sale');
  });
  test('belongs to nobody until the last second', () => {
    assert.equal(standOf(bought, open, until - 1), 'waiting');
    assert.equal(standOf(bought, open, until), 'over');
    assert.equal(standOf(bought, open, until + 1), 'over');
  });
  test('goes to the buyer only if the proof came before that second', () => {
    assert.equal(standOf(bought, brokenAt(until - 1), until - 1), 'broken');
    assert.equal(standOf(bought, brokenAt(until - 1), until + 9), 'broken');
    assert.equal(standOf(bought, brokenAt(until), until), 'over');
    assert.equal(standOf(bought, brokenAt(until + 1), until + 1), 'over');
  });
});
