/** The command line, as somebody meets it who has only read the README. Asks no network. */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { suite, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../src/cli.ts', import.meta.url));
const dudkey = (...words: string[]) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [CLI, ...words], {
    encoding: 'utf8',
    input: '',
  });
  return { status, stdout, stderr };
};

suite('the command line', () => {
  test('knows every command that we write about', () => {
    const readme = readFileSync(new URL('../docs/details.md', import.meta.url), 'utf8');
    const shown = new Set([...readme.matchAll(/npm run dudkey (\w+)/g)].map(([, name]) => name));
    assert.ok(shown.size > 5);
    const { status, stdout } = dudkey();
    assert.equal(status, 0);
    for (const name of shown) assert.match(stdout, new RegExp(`npm run dudkey ${name} `));
  });

  test('shows them to somebody who asks for something else, and fails', () => {
    const { status, stdout } = dudkey('open', 'USDC');
    assert.equal(status, 1);
    assert.equal(stdout, dudkey().stdout);
  });

  test('knows a sale by its number', () => {
    for (const words of [['buy', 'TRYME'], ['settle', '1x'], ['buy']]) {
      const { status, stdout, stderr } = dudkey(...words);
      assert.equal(status, 1);
      assert.equal(stdout, '');
      assert.match(stderr, /A sale has a number/);
    }
  });

  test('says which option it does not know', () => {
    const { status, stdout, stderr } = dudkey('find', 'USDC', '--pots', '5');
    assert.equal(status, 1);
    assert.equal(stdout, '');
    assert.equal(stderr, `Unknown option '--pots'. "npm run dudkey" lists them all.\n`);
  });

  test('has every option in its help', () => {
    const options = readFileSync(new URL('../src/commands/options.ts', import.meta.url), 'utf8');
    const known = [...options.matchAll(/^\s+'?([a-z-]+)'?: \{ type: '/gm)].map(([, name]) => name);
    assert.ok(known.length > 10);
    const { stdout } = dudkey();
    for (const name of known) {
      if (name !== 'help') assert.match(stdout, new RegExp(`--${name}[ ,]`));
    }
  });

  test('says how a token is written', () => {
    const { status, stdout, stderr } = dudkey('find', 'USDC');
    assert.equal(status, 1);
    assert.equal(stdout, '');
    assert.match(stderr, /^A token is written CODE:ISSUER/);
  });
});
