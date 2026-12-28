/** Guests who do not take the usual way, and pages of unusual sizes. */

import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import type { Page } from 'playwright-core';
import lists from '../../data/lists.json' with { type: 'json' };
import { BOUGHT_NONE, PLAY } from '../../web/src/steps.ts';
import {
  type Guest,
  KEYBOARD,
  LAPTOP,
  LIVE,
  PHONE,
  address,
  hiddenLimits,
  tooSmall,
  visit,
} from './guest.ts';

/** Most of this is about words. Without 3D it takes a few seconds. */
const READER: Guest = { ...KEYBOARD, by: 'mouse' };

const click = (page: Page, stop: string, words: string) =>
  page.locator(`#slip-${stop}`).getByText(words, { exact: true }).click();
const told = async (page: Page, stop: string) => {
  await page.locator(`#slip-${stop}[data-phase="after"]`).waitFor();
  return (await page.locator(`#slip-${stop} .rows`).innerText()).replace(/\s+/g, ' ');
};
const walkTo = async (page: Page, stop: string) => {
  await page.locator(`.plan [data-go="${stop}"]`).click();
  await page.locator(`#stop-${stop}:not([inert])`).waitFor();
};

/** Nobody at the test network answers, so the page offers the run in evidence/. */
async function checkIn(page: Page): Promise<void> {
  await walkTo(page, 'office');
  await click(page, 'office', 'Ring the bell');
  await click(page, 'office', 'See a recorded run');
  await told(page, 'office');
}

async function breakIn(page: Page): Promise<void> {
  await walkTo(page, '101');
  await page
    .locator('#slip-101')
    .getByLabel(/^Step 3/)
    .click();
  await click(page, '101', PLAY);
  await told(page, '101');
}

suite('a guest of the recorded run', { skip: LIVE }, () => {
  test('gets no money back for something that they never bought', () =>
    visit('bought nothing', READER, async (page) => {
      await checkIn(page);
      await breakIn(page);
      await click(page, '101', BOUGHT_NONE['break-in'].next);
      // Before the button too. Nothing in the meter is theirs, so nobody may say so.
      const before = await page.locator('#slip-101 .rows').innerText();
      assert.match(before, /You bought none/);
      assert.doesNotMatch(before, /Your 40 XLM/);
      await click(page, '101', PLAY);
      assert.match(await told(page, '101'), /You did not buy any/);
    }));

  test('is told at the end that it was a recording, and not their own visit', () =>
    visit('whose visit', READER, async (page) => {
      const slip = page.locator('#slip-road');
      assert.match(await slip.innerText(), /what you have just proved/i);
      await checkIn(page);
      await breakIn(page);
      await walkTo(page, 'road');
      const words = await slip.innerText();
      assert.match(words, /A recording of \d+ \w+ \d{4}\. Nothing is sent\./);
      assert.match(words, /what this recording shows/i);
      assert.match(words, /The transactions of that run: \d+/);
      assert.doesNotMatch(words, /your visit|you have/i);
    }));

  test('cannot buy any more once the promise is broken', () =>
    visit('too late to buy', READER, async (page) => {
      await checkIn(page);
      await breakIn(page);
      await page
        .locator('#slip-101')
        .getByLabel(/^Step 2/)
        .click();
      await click(page, '101', PLAY);
      assert.match(await told(page, '101'), /The contract did not sell you any/);
    }));

  test('reads on the receipt what happened, in words', () =>
    visit('the receipt', READER, async (page) => {
      await checkIn(page);
      await breakIn(page);
      const lines = await page.locator('#register li > :first-child').allTextContents();
      assert.ok(lines.includes('BYBOOK: second signer tried'), lines.join('\n'));
      assert.ok(!lines.some((line) => /[a-z][A-Z]/.test(line)), lines.join('\n'));
    }));

  test('hears it if even the recorded run does not arrive', () =>
    visit('no recorded run', READER, async (page) => {
      await page.route('**/testnet-run*', (route) => route.fulfill({ body: 'gone' }));
      await walkTo(page, 'office');
      await click(page, 'office', 'Ring the bell');
      await click(page, 'office', 'See a recorded run');
      await page.getByText('The recorded run did not arrive.', { exact: true }).waitFor();
    }));
});

suite('the last stop', { skip: LIVE }, () => {
  test('no link takes the visit away', () =>
    visit('links', READER, async (page) => {
      const same = await page
        // At the sign nobody has begun one yet.
        .locator('main a[href]:not([data-go]):not([target="_blank"]):not(#slip-sign *)')
        .allTextContents();
      assert.deepEqual(same, []);
    }));

  test('the receipt opens with the space key', () =>
    visit('space key', LAPTOP, async (page) => {
      await checkIn(page);
      await walkTo(page, 'road');
      await page.locator('#receipt summary').focus();
      await page.keyboard.press('Space');
      assert.ok(await page.locator('#receipt').evaluate((one) => (one as HTMLDetailsElement).open));
    }));

  const size = (width: number, height: number): Guest => ({
    ...PHONE,
    options: { ...PHONE.options, viewport: { width, height } },
  });
  const screen = (width: number, height: number): Guest => ({
    ...LAPTOP,
    options: { viewport: { width, height } },
  });
  for (const [name, guest] of [
    ['a phone', PHONE],
    ['a small phone', size(320, 568)],
    ['a phone on its side', size(844, 390)],
    ['a tablet', size(820, 1180)],
    ['a laptop', LAPTOP],
    ['a larger laptop', screen(1534, 847)],
    ['a large screen', screen(1920, 1080)],
  ] as const) {
    test(`everything on the billboard can be read on ${name}`, () =>
      visit(`billboard on ${name}`, guest, async (page) => {
        await walkTo(page, 'road');
        await page.waitForTimeout(1000);
        const { cut, smallest } = await page.locator('#billboard').evaluate((board) => ({
          cut: board.scrollHeight - board.clientHeight,
          smallest: Math.min(
            ...[...board.querySelectorAll('p, h3, li, a')]
              .filter((one) => one.getClientRects().length > 0)
              .map((one) => parseFloat(getComputedStyle(one).fontSize)),
          ),
        }));
        assert.ok(cut <= 1, `${cut} pixels are cut off`);
        assert.ok(smallest >= 10, `letters of ${smallest} pixels`);
      }));
  }

  // An old laptop, with the bars of its browser. The band of the recorded run takes the most room.
  test('what to know first is in sight on a low window, and large enough to read', () =>
    visit('low window', screen(1366, 600), async (page) => {
      await checkIn(page);
      const smallest = await page
        .locator('#slip-office :is(dt, dd, .head span)')
        .evaluateAll((all) =>
          Math.min(...all.map((one) => parseFloat(getComputedStyle(one).fontSize))),
        );
      assert.ok(smallest >= 11, `letters of ${smallest} pixels`);
      await walkTo(page, 'road');
      await page.waitForTimeout(1000);
      assert.equal(await hiddenLimits(page), 0);
    }));
});

suite('the lists of wallets', { skip: LIVE }, () => {
  const to = (page: Page) => page.goto(new URL('wallet/', address).href);

  test('are a board with a key for each token of which more can be made', () =>
    visit('the board', READER, async (page) => {
      await to(page);
      const boards = page.locator('.board');
      await boards.last().waitFor();
      const count = (...verdicts: string[]) =>
        lists.tokens.filter(({ verdict }) => verdicts.includes(verdict)).length;
      const hanging = page.locator('.board svg:not(.hook)');
      const growing = count('open', 'leaking', 'broken');
      assert.equal(await page.locator('.board a').count(), lists.tokens.length);
      assert.equal(await hanging.count(), growing);
      assert.equal(
        await page.locator('.board .hook').count(),
        count('locked', 'sealed', 'backed', 'unsure'),
      );
      const headline = await page.locator('#headline').innerText();
      assert.match(headline, new RegExp(`${growing} out of ${lists.tokens.length}`, 'i'));
      // The most widely held one without a key.
      const aqua = page.locator('.board').getByText('AQUA', { exact: true });
      assert.match(
        (await aqua.getAttribute('title'))!,
        /hold it\. On the list of Stellar, Soroswap/,
      );
      await aqua.click();
      await page.waitForURL(/token\/\?AQUA-G[A-Z2-7]{55}&mainnet$/);
    }));

  test('say so if they did not arrive', () =>
    visit('no lists', READER, async (page) => {
      await page.route('**/lists.json', (route) => route.fulfill({ status: 204 }));
      await to(page);
      await page.getByText('The list did not arrive.').waitFor();
      assert.match(await page.locator('#headline').innerText(), /nobody could look/i);
    }));
});

suite('what one can press', { skip: LIVE }, () => {
  for (const [name, guest] of [
    ['a finger', PHONE],
    ['a mouse', LAPTOP],
  ] as const) {
    test(`is large enough for ${name}`, () =>
      visit(`size for ${name}`, guest, async (page) => {
        assert.deepEqual(await tooSmall(page), []);
        for (const path of ['token/', 'sale/', 'receipt/', 'payout/', 'list/', 'wallet/']) {
          await page.goto(new URL(path, address).href);
          await page.locator('.row').first().waitFor();
          await page.locator('.leaks, .log a, .arrow, .board a').last().waitFor();
          assert.deepEqual(await tooSmall(page), [], path);
        }
      }));
  }
});
