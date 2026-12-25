/** What we say in public has to match what is in the files. */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { suite, test } from 'node:test';
import census from '../data/mainnet-census.json' with { type: 'json' };
import testnet from '../deployments/testnet.json' with { type: 'json' };
import run from '../evidence/testnet-run.json' with { type: 'json' };
import { toUnits } from '../src/amount.ts';
import { ATTACKS } from '../src/attacks.ts';
import { summary, thousands as count } from '../src/census.ts';

const file = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const text = (path: string) =>
  file(path)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
const page = text('../web/index.html');
const readme = text('../README.md');
const security = text('../SECURITY.md');

suite('the census', () => {
  const { leaking, promised, bytesRead } = census;
  const { locked, selling, holders, entries, day } = summary(census);
  const at = (atLeast: number) =>
    census.tokens.find(({ holdersAtLeast }) => holdersAtLeast === atLeast)!;
  const says = (where: string, ...claims: string[]) =>
    claims.forEach((claim) => assert.ok(where.includes(claim), claim));

  test('is told right on the page', () => {
    says(
      page,
      `${locked} tokens on the real network have a locked issuer`,
      `${selling} of them can still make new units`,
      `One of the ${selling} has ${holders} holders`,
      `All ${entries} million entries of the ledger, ${day} .`,
    );
  });

  test('is told right in the README', () => {
    const others = leaking.filter(({ ways }) => ways.every(({ way }) => way === 'admin'));
    const large = leaking.filter((one) => one.holders >= 100);
    says(
      readme,
      `all ${entries} million entries, on ${day} (`,
      `${Math.round(bytesRead / 1e9)} GB unpacked`,
      `Their issuer is locked | ${locked} | ${count(at(100).locked)} |`,
      `**${leaking.length}**: ${selling} through an offer, ` +
        `${others.length} because their contract obeys another one, ` +
        `0 through an allowance | ${large.length} |`,
      `Their issuer was deleted | ${count(at(1).gone)} | ${count(at(100).gone)} |`,
      `offer has ${holders} of them`,
      `All ${count(at(1).tokens)} that somebody holds`,
    );
    assert.equal(leaking.length, Number(selling) + others.length);
  });

  test('compares what teams promise with what there is', () => {
    const made = (one: { most: string; supply: string }) =>
      Number(toUnits(one.supply)) / Number(toUnits(one.most));
    const open = promised.filter((one) => !one.locked);
    const nearly = open.filter((one) => made(one) >= 0.9 && made(one) <= 1);
    const [mobi] = promised.filter(({ token }) => token.startsWith('MOBI:GA6HCMBL'));
    says(
      readme,
      `${promised.length} tokens with a hundred holders or more have such a promise`,
      `of **${promised.filter((one) => made(one) > 1).length}** there are more already`,
      `which ${count(mobi!.holders)} accounts hold`,
      `It is one of ${open.length} tokens`,
      `${nearly.length} of these are at nine tenths of their promise or beyond`,
    );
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

  test('used the contracts that we name', () => {
    assert.equal(run.pot, testnet.pot);
    assert.equal(run.desk.contract, testnet.desk.contract);
    assert.ok(file('../web/index.html').includes(run.pot));
  });

  test('tried every attack, and none worked on the sealed token', () => {
    assert.equal(run.asExpected, true);
    for (const { id } of ATTACKS)
      assert.ok(
        answers.some((answer) => answer.id === id),
        id,
      );
    assert.ok(answers.every(({ SEALED }) => SEALED.ok === false));
    assert.ok(security.includes(`${answers.length} on a sealed token, and none works`));
  });

  test('shows what the usual lock leaves open', () => {
    const leaks = ATTACKS.filter(({ leaks }) => leaks).map(({ id }) => id);
    const worked = answers.filter((answer) => 'BYBOOK' in answer && answer.BYBOOK?.ok);
    assert.deepEqual(worked.map(({ id }) => id).sort(), leaks.sort());
  });
});

suite('what was tried on the contracts', () => {
  const lines = (path: string, start: RegExp) =>
    file(path)
      .split('\n')
      .filter((line) => start.test(line)).length;

  test('is counted right on the page about security', () => {
    const tests = (name: string) => lines(`../contracts/${name}/src/test.rs`, /^\s*#\[test\]/);
    assert.ok(security.includes(`${tests('pot')} for [the pot]`));
    assert.ok(security.includes(`${tests('desk')} for [the desk]`));
    assert.ok(security.includes(`points at ${lines('../.github/scanner.txt', /^[a-z]/)} places`));
  });
});
