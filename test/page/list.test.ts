/** Somebody who sells, shows or holds many tokens. How to run this is in visit.test.ts. */

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { suite, test } from 'node:test';
import type { Page } from 'playwright-core';
import run from '../../evidence/testnet-run.json' with { type: 'json' };
import { LAPTOP, LIVE, PHONE, address, visit } from './guest.ts';

const SEALED = run.tokens.find((token) => token.startsWith('SEALED:'))!;
/** Its team can always make more, and says so. */
const USDC = 'USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN';

const parts = (page: Page) => ({
  field: page.getByLabel('Code and issuer of each, one in a line'),
  look: page.getByRole('button', { name: 'Look at all of them' }),
  headline: page.locator('#headline'),
  register: page.locator('#register'),
});
const listAt = (query = '') => new URL(`list/${query}`, address).href;

suite('a whole list while no network answers', { skip: LIVE }, () => {
  test('is no yes, and names every line that nobody could read', () =>
    visit('list', LAPTOP, async (page) => {
      const { field, look, headline, register } = parts(page);
      await page.goto(new URL('token/', address).href);
      await page.getByRole('link', { name: 'Paste a whole list' }).click();
      await field.fill('BYBOOK');
      await look.click();
      await page.getByRole('status').getByText('We found no token in that.').waitFor();

      const list = `Code,Issuer\n${SEALED}\n${USDC}\nBYBOOK`;
      await field.fill(list);
      await look.click();
      await headline.getByText('We could not look at 2 of 2.').waitFor();
      const said = await register.innerText();
      assert.equal(said.match(/The network gave no answer\./g)?.length, 2);
      assert.match(said, /We found no token in this line: BYBOOK/);
      assert.doesNotMatch(said, /Issuer$/m);
      assert.ok(await look.evaluate((button) => button === document.activeElement));

      await page.reload();
      assert.equal(await field.inputValue(), list, 'the list is still there the next time');
    }));
});

suite('a whole list', { skip: !LIVE }, () => {
  test('says which can still grow, and the next time what has changed', () =>
    visit('list', PHONE, async (page) => {
      const { field, look, headline, register } = parts(page);
      await page.goto(listAt());
      await field.fill(`${SEALED}\n${USDC}`);
      await look.tap();
      await headline.getByText('1 of 2 can still grow.').waitFor();
      const said = await register.innerText();
      // What needs a look stands first, although it was the last in the list.
      assert.match(
        said,
        /USDC\s+\d+ signers still count[^]+SEALED\s+No way to make more was found/,
      );
      assert.doesNotMatch(said, /Since last time/i);

      const saving = page.waitForEvent('download');
      await page.getByRole('link', { name: 'Save the answers' }).tap();
      const file = await (await saving).path();
      const { tokens } = JSON.parse(await readFile(file, 'utf8')) as {
        tokens: { token: string; yes: boolean }[];
      };
      assert.deepEqual(
        tokens.map(({ token, yes }) => [token, yes]),
        [
          [SEALED, true],
          [USDC, false],
        ],
      );

      // As if there had been fewer the last time.
      await page.evaluate((name) => {
        const kept = JSON.parse(localStorage.getItem('dudkey list')!);
        kept.notes[name].supply = '1';
        localStorage.setItem('dudkey list', JSON.stringify(kept));
      }, SEALED);
      const changed = register.getByText(/^(This has changed:|Nothing has changed\.)$/);
      const news = register
        .getByRole('listitem')
        .filter({ hasText: /There are [\d,.]+ (more|fewer)\.$/ });
      // There can be more or fewer USDC at any moment, and then the page has to say that too.
      const ofSealed = news.filter({ hasNotText: 'USDC' });
      await page.reload();
      await changed.waitFor();
      assert.match(await ofSealed.innerText(), /^SEALED\s+There are 999,999 more\.$/);
      await page.reload();
      await changed.waitFor();
      assert.equal(await ofSealed.count(), 0);
      const quiet = (await changed.innerText()) === 'Nothing has changed.';
      assert.equal(await news.count(), quiet ? 0 : 1);

      // Somebody sends another list. It does not take the place of this one.
      await page.goto(listAt(`?${USDC.replace(':', '-')}`));
      await headline.getByText('1 of 1 can still grow.').waitFor();
      await page.goto(listAt());
      assert.equal(await field.inputValue(), `${SEALED}\n${USDC}`);
      await headline.getByText('1 of 2 can still grow.').waitFor();
    }));
});
