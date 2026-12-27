import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DAY } from '../src/plan.ts';
import { timeInWords } from '../src/warranty.ts';

test('a buyer reads how long a warranty is, and never that it is longer', () => {
  const words: [seconds: number, words: string][] = [
    [1, '1 second'],
    [600, '10 minutes'],
    [3600, '1 hour'],
    [5400, '1 hour 30 minutes'],
    [DAY, '1 day'],
    [1.5 * DAY, '1 day 12 hours'],
    [30 * DAY, '30 days'],
    [30 * DAY - 1, '29 days 23 hours 59 minutes 59 seconds'],
  ];
  for (const [seconds, said] of words) assert.equal(timeInWords(seconds), said);
});
