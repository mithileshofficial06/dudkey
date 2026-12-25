/** What we say in public has to match what is in the files. */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { suite, test } from 'node:test';
import census from '../data/mainnet-census.json' with { type: 'json' };
import testnet from '../deployments/testnet.json' with { type: 'json' };
import run from '../evidence/testnet-run.json' with { type: 'json' };
import { pretty } from '../src/amount.ts';
import { ATTACKS } from '../src/attacks.ts';
import { CENSUS_LEDGER } from '../src/find.ts';

const count = (number: number) => pretty(BigInt(number) * 10_000_000n);
const text = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
const page = text('../web/index.html');
const readme = text('../README.md');

suite('the census', () => {
  const by = (way: string) =>
    census.leaking.filter(({ ways }) => ways.some((one) => one.way === way));
  const largest = Math.max(...by('offer').map(({ holders }) => holders));

  test('is the one the scanner relies on', () => {
    assert.equal(census.ledger, CENSUS_LEDGER);
    assert.equal(by('allowance').length, 0);
  });

  test('is told right on the page', () => {
    assert.ok(page.includes(`${count(census.tokens[0]!.locked)} tokens on the real network`));
    assert.ok(page.includes(`${by('offer').length} of them can still make new units`));
    assert.ok(page.includes(`One of the ${by('offer').length} has ${count(largest)} holders`));
    assert.ok(page.includes(`All ${Math.round(census.entriesRead / 1e6)} million entries`));
  });

  test('is told right in the README', () => {
    const [all] = census.tokens;
    const { locked } = census.tokens.find(({ holdersAtLeast }) => holdersAtLeast === 100)!;
    assert.ok(readme.includes(`${count(locked)} of them with a hundred holders or more`));
    const obeyed = by('admin').filter(({ ways }) => ways.every(({ way }) => way !== 'offer'));
    assert.ok(readme.includes(`Their issuer is locked | ${count(all!.locked)} |`));
    assert.ok(readme.includes(`Their issuer was deleted | ${count(all!.gone)} |`));
    assert.ok(
      readme.includes(
        `**${census.leaking.length}**: ${by('offer').length} through an offer, ` +
          `${obeyed.length} because their contract obeys another one`,
      ),
    );
    assert.ok(readme.includes(`offer has ${count(largest)} of them`));
  });
});

suite('the run on testnet', () => {
  const answers = run.attacks.map(({ id, answers }) => ({ id, ...answers }));

  test('gave the numbers of the README', () => {
    const score = (name: 'OPENED' | 'BYBOOK' | 'SEALED') => {
      const tried = answers.flatMap((answer) => (name in answer ? [answer[name]!] : []));
      return `${tried.filter(({ ok }) => ok).length} of ${tried.length}`;
    };
    assert.ok(
      readme.includes(`| ${score('OPENED')} | **${score('BYBOOK')}** | **${score('SEALED')}** |`),
    );
  });

  test('used the contract that we name', () => {
    assert.equal(run.pot, testnet.pot);
    assert.ok(
      readFileSync(new URL('../web/index.html', import.meta.url), 'utf8').includes(run.pot),
    );
  });

  test('tried every attack, and none worked on the sealed token', () => {
    assert.equal(run.asExpected, true);
    for (const { id } of ATTACKS)
      assert.ok(
        answers.some((answer) => answer.id === id),
        id,
      );
    assert.ok(answers.every(({ SEALED }) => SEALED.ok === false));
  });

  test('shows what the usual lock leaves open', () => {
    const leaks = ATTACKS.filter(({ leaks }) => leaks).map(({ id }) => id);
    const worked = answers.filter((answer) => 'BYBOOK' in answer && answer.BYBOOK?.ok);
    assert.deepEqual(worked.map(({ id }) => id).sort(), leaks.sort());
  });
});
