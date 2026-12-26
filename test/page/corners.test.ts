/** Guests who do not take the usual way, and pages of unusual sizes. */

import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import type { Page } from 'playwright-core';
import { type Guest, KEYBOARD, LAPTOP, LIVE, PHONE, visit } from './guest.ts';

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
  await click(page, '101', 'Try them all');
  await told(page, '101');
}

suite('a guest of the recorded run', { skip: LIVE }, () => {
  test('gets no money back for something that they never bought', () =>
    visit('bought nothing', READER, async (page) => {
      await checkIn(page);
      await breakIn(page);
      await click(page, '101', 'Get your money back');
      await click(page, '101', 'Get 40 XLM back');
      assert.match(await told(page, '101'), /You did not buy any/);
    }));

  test('cannot buy any more once the promise is broken', () =>
    visit('too late to buy', READER, async (page) => {
      await checkIn(page);
      await breakIn(page);
      await page
        .locator('#slip-101')
        .getByLabel(/^Step 2/)
        .click();
      await click(page, '101', 'Pay 50 XLM');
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
        .locator('main a[href]:not([data-go]):not([target="_blank"])')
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
  for (const [name, guest] of [
    ['a phone', PHONE],
    ['a small phone', size(320, 568)],
    ['a phone on its side', size(844, 390)],
    ['a tablet', size(820, 1180)],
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
});

suite('when the graphics card gives up', { skip: LIVE }, () => {
  test('the headline stays, and the motel comes back', () =>
    visit('graphics card', LAPTOP, async (page) => {
      const heading = page.locator('#h-sign');
      const wide = async () => (await heading.boundingBox())!.width;
      await page.waitForFunction(() => !document.documentElement.classList.contains('arrived'));
      assert.ok((await wide()) < 2, 'the letters on the wire are the headline');
      await page.evaluate(() => {
        const gl = document.querySelector<HTMLCanvasElement>('#scene')!.getContext('webgl2')!;
        const card = gl.getExtension('WEBGL_lose_context')!;
        Object.assign(window, { card });
        card.loseContext();
      });
      await page.locator('html.dark').waitFor();
      assert.ok((await wide()) > 200, 'the headline can be read without the motel');
      await page.evaluate(() =>
        (window as unknown as { card: WEBGL_lose_context }).card.restoreContext(),
      );
      await page.locator('html:not(.dark)').waitFor();
      assert.ok((await wide()) < 2);
    }));
});
