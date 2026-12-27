import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fromUnits, pretty, rough, rounded, toUnits } from '../src/amount.ts';

test('an amount becomes units and comes back the same', () => {
  for (const [text, units] of [
    ['0', 0n],
    ['0.0000001', 1n],
    ['12.5', 125_000_000n],
    ['1000000', 10_000_000_000_000n],
    ['922337203685.4775807', 2n ** 63n - 1n],
  ] as const) {
    assert.equal(toUnits(text), units);
    assert.equal(fromUnits(units), text);
  }
});

test('what is not an amount is refused', () => {
  for (const text of ['', '-1', '1,5', '.5', '1.', '1e3', '0.00000001', 'XLM']) {
    assert.throws(() => toUnits(text), /Not an amount: .|^Error: An amount is missing/, text);
  }
});

test('people get commas', () => {
  assert.equal(pretty(84_304_187_944_736_658n), '8,430,418,794.4736658');
  assert.equal(pretty(10_000_000_000_001n), '1,000,000.0000001');
  assert.equal(pretty(1n), '0.0000001');
  assert.equal(rough(9_750_980_500_975n), '975,098');
  assert.equal(rough(1_009_999_999n), '100');
  // No amount that is there looks like nothing.
  assert.equal(rough(0n), '0');
  assert.equal(rough(1n), '0.0000001');
  assert.equal(rough(3_000_000n), '0.3');
  assert.equal(rough(10_000_000n), '1');
  assert.equal(rough(19_999_999n), '1.9999999');
});

test('leaves out the small change of a large amount, but never almost one', () => {
  assert.equal(rounded(toUnits('8430418794.4736658')), '8,430,418,794');
  assert.equal(rounded(toUnits('999999.9999999')), '999,999.9999999');
  assert.equal(rounded(toUnits('1000')), '1,000');
  assert.equal(rounded(toUnits('12.5')), '12.5');
});
