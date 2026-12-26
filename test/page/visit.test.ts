/**
 * The page in a real browser. A visitor goes through all seven steps and only presses what the
 * page offers. `npm run build:web` has to come first.
 *
 *     npm run test:page                    no network answers, so the page has to show the
 *                                          recorded run, and every link has to belong to it
 *     LIVE=1 npm run test:page             on testnet. Afterwards we ask the ledger whether it
 *                                          says the same as the page
 *     PAGE=https://... npm run test:page   the same with a page that is published already
 *
 * It starts the Chrome of this computer with an empty profile. CHANNEL names another browser.
 */

import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import type { Page } from 'playwright-core';
import run from '../../evidence/testnet-run.json' with { type: 'json' };
import { supplyOf } from '../../src/find.ts';
import { Net, TESTNET } from '../../src/network.ts';
import { SUPPLY } from '../../src/rooms.ts';
import { parseToken } from '../../src/token.ts';
import { STEPS, type StepId } from '../../web/src/steps.ts';
import { type Guest, KEYBOARD, LAPTOP, LIVE, PHONE, press, visit } from './guest.ts';

/** What the page has to say after each step. */
const SAYS: Record<StepId, RegExp> = {
  'check-in': /Both tokens exist, a million units each/,
  buy: /You own 10,000 BYBOOK/,
  'break-in': /key made one more BYBOOK, and the forgotten offer sold 5,000 more/,
  'money-back': /40 of your 50 XLM are back, and you keep the 10,000 BYBOOK/,
  seal: /the last key turned itself off/,
  'try-again': /Six tries, no way in\. The 100 XLM are still there/,
  look: /to make more NLT/,
};

/** Goes through all steps. Gives every link that the slips show as a proof. */
async function walk(page: Page, guest: Guest): Promise<string[]> {
  const proofs: string[] = [];
  await press(page, guest, '#slip-sign', 'Check in and try it');
  for (const { id, stop, title, button, next } of STEPS) {
    const slip = page.locator(`#slip-${stop}`);
    const says = async () => (await slip.innerText()).replace(/\s+/g, ' ');
    const over = page.locator(`#slip-${stop}:is([data-phase="after"], [data-phase="failed"])`);
    await slip.locator('.stub.now', { hasText: title }).waitFor();
    await press(
      page,
      guest,
      id === 'look' ? '#look' : `#slip-${stop}`,
      id === 'look' ? 'NLT' : button,
    );
    await over.waitFor();
    if (!LIVE && id === 'check-in') {
      // Nobody at the test network answers. The visitor hears it, and gets the recorded run.
      assert.match(await says(), /sorry/i);
      await press(page, guest, '#slip-office', 'See a recorded run');
      await page.locator('#slip-office[data-phase="after"]').waitFor();
    }
    if (!LIVE && id === 'look') {
      // This one cannot be recorded. The page must not sound as if it had looked.
      assert.match(await says(), /sorry The network gave no answer/i);
      break;
    }
    assert.match(await says(), SAYS[id]);
    if (!LIVE) assert.match(await says(), new RegExp(`Recorded on ${day(run.ranAt)}`, 'i'));
    const links = await linksIn(page, `#slip-${stop}`);
    // The last step only reads. It shows the page of the token instead of a transaction.
    if (id !== 'look') assert.notEqual(links.length, 0, `"${title}" has no proof`);
    proofs.push(...links);
    await press(page, guest, `#slip-${stop}`, next);
  }
  return proofs;
}

const linksIn = (page: Page, place: string) =>
  page
    .locator(`${place} a[href*="/tx/"]`)
    .evaluateAll((links) => links.map((a) => (a as HTMLAnchorElement).href));

const day = (time: string) =>
  new Date(time).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

suite('a visit while no network answers', { skip: LIVE }, () => {
  const { steps, attacks, warranty } = run;
  const known = new Set(
    [
      ...steps,
      ...warranty.trades,
      ...attacks.flatMap(({ answers }) => Object.values(answers)),
    ].flatMap((one) => ('hash' in one && one.hash ? [one.hash] : [])),
  );

  for (const [name, guest] of [
    ['on a laptop', LAPTOP],
    ['on a phone', PHONE],
    ['with a keyboard, and without 3D', KEYBOARD],
  ] as const) {
    test(name, () =>
      visit(name, guest, async (page) => {
        const proofs = await walk(page, guest);
        for (const link of [...proofs, ...(await linksIn(page, '#register'))]) {
          assert.ok(known.has(link.split('/').at(-1)!), `${link} is not in evidence/`);
        }
      }),
    );
  }
});

suite('a visit on a bad line', { skip: LIVE }, () => {
  test('whoever is faster than the motel goes in as soon as it is there', () => {
    let arrive = () => {};
    const motel = new Promise<void>((there) => (arrive = there));
    let lost = false;
    const guest: Guest = {
      ...LAPTOP,
      async line(route) {
        await motel;
        // One file gets lost. The page has to ask again.
        const first = !lost && route.request().url().endsWith('motel-sky.webp');
        if (first) lost = true;
        await (first ? route.abort('connectionreset') : route.continue());
      },
      async early(page) {
        const { height } = (await page.locator('#h-sign').boundingBox())!;
        assert.ok(height > 100, 'the headline is there before the motel');
        await press(page, LAPTOP, '#slip-sign', 'Check in and try it');
        await page.getByText('You go in as soon as the motel is here.').waitFor();
        arrive();
      },
    };
    return visit('faster than the motel', guest, async (page) => {
      await page.locator('#stop-office:not([inert])').waitFor();
      assert.equal(new URL(page.url()).hash, '#office');
      assert.ok(lost);
    });
  });

  test('nobody has to wait for the motel', () => {
    const guest: Guest = {
      ...LAPTOP,
      flat: true,
      // None of the files ever comes.
      line: () => new Promise(() => {}),
      early: (page) => page.getByRole('button', { name: 'Go on without it' }).click(),
    };
    return visit('without the motel', guest, async (page) => {
      await press(page, guest, '#slip-sign', 'Check in and try it');
      await press(page, guest, '#slip-office', STEPS[0]!.button);
      await page.locator('#slip-office[data-phase="failed"]').waitFor();
    });
  });
});

suite('a visit on testnet', { skip: !LIVE }, () => {
  test('ends with a ledger that says the same as the page', () =>
    visit('live', LAPTOP, async (page) => {
      await walk(page, LAPTOP);
      assert.equal(await page.locator('#proved .row.open').count(), 0);

      const lines = await page.locator('#register li').evaluateAll((all) =>
        all.map((one) => ({
          what: one.firstElementChild!.textContent,
          refused: one.lastElementChild!.textContent === 'refused',
          hash: one.querySelector('a')?.href.split('/').at(-1),
        })),
      );
      assert.notEqual(lines.length, 0, 'a visit without transactions');
      const issuers = new Map<string, string>();
      for (const { what, refused, hash } of lines) {
        if (!hash) continue; // The network refused it before it got to the ledger.
        const answer = await fetch(`${TESTNET.horizon}/transactions/${hash}`);
        const { successful, source_account: source } = await answer.json();
        assert.equal(successful, !refused, `${what}: ${hash}`);
        if (/: (last key off|locked by the book)$/.test(what))
          issuers.set(what.split(':')[0]!, source);
      }

      const units = (code: string) =>
        supplyOf(new Net(TESTNET), parseToken(`${code}:${issuers.get(code)}`));
      assert.equal(await units('SEALED'), SUPPLY);
      assert.ok((await units('BYBOOK')) > SUPPLY);
    }));
});
