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
import race from '../../evidence/deadlines.json' with { type: 'json' };
import run from '../../evidence/testnet-run.json' with { type: 'json' };
import { toUnits } from '../../src/amount.ts';
import { supplyOf } from '../../src/find.ts';
import { Net, TESTNET } from '../../src/network.ts';
import { SUPPLY } from '../../src/rooms.ts';
import { storyOf } from '../../src/story.ts';
import { dayOf } from '../../src/time.ts';
import { parseToken } from '../../src/token.ts';
import { readSale } from '../../src/warranty.ts';
import { PLAY, STEPS, type StepId } from '../../web/src/steps.ts';
import {
  type Guest,
  KEYBOARD,
  LAPTOP,
  LIVE,
  PHONE,
  address,
  hiddenLimits,
  press,
  tooSmall,
  visit,
} from './guest.ts';

const PUBLISHED = 'https://mithileshofficial06.github.io/dudkey/';
/** What the page has to say after each step. */
const SAYS: Record<StepId, RegExp> = {
  'check-in': /Both tokens exist, a million of each/,
  buy: /You own 10,000 BYBOOK/,
  'break-in': /key made 0\.0000001 BYBOOK, and the forgotten offer sold 5,000 more/,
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
    // Nobody pays or breaks in while a recorded run is shown, so its buttons do not say so.
    const label = LIVE || id === 'check-in' ? button : PLAY;
    await press(
      page,
      guest,
      id === 'look' ? '#look' : `#slip-${stop}`,
      id === 'look' ? 'NLT' : label,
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
    if (!LIVE) assert.ok((await says()).includes(BAND));
    // The time comes from the sale of that day, and not from what the page would do now.
    if (!LIVE && id === 'buy') assert.match(await says(), /40 wait with a contract for 10 minutes/);
    const links = await linksIn(page, `#slip-${stop}`);
    // The last step only reads. It shows the page of the token instead of a transaction.
    if (id !== 'look') assert.notEqual(links.length, 0, `"${title}" has no proof`);
    proofs.push(...links);
    await press(page, guest, `#slip-${stop}`, next);
  }
  return proofs;
}

/** What the slips say about a run that is not now. */
const BAND = `A recording of ${dayOf(run.ranAt)}. Nothing is sent.`;

const linksIn = (page: Page, place: string) =>
  page
    .locator(`${place} a[href*="/receipt/?"]`)
    .evaluateAll((links) => links.map((a) => (a as HTMLAnchorElement).href));

/** Sites of others load the published dudkey.js. Here they get the one that was built just now. */
const useOurs = (page: Page) =>
  page.route(`${PUBLISHED}**`, async (route) => {
    const url = route.request().url().replace(PUBLISHED, address);
    const response = await route.fetch({ url });
    const headers = { ...response.headers(), 'access-control-allow-origin': '*' };
    await route.fulfill({ response, headers });
  });

/** The transaction that a receipt is about. */
const hashIn = (link: string) => link.split('?').at(-1)!;

suite('a visit while no network answers', { skip: LIVE }, () => {
  const { steps, attacks, warranty } = run;
  const paidBack = warranty.trades.find(({ what }) => what.startsWith('BYBOOK: the promise'));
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
          assert.ok(known.has(hashIn(link)), `${link} is not in evidence/`);
        }
        if (guest !== LAPTOP) return;
        // The last slip has the most to say now, and what to know first is still in sight on a low window.
        await page.setViewportSize({ width: 1366, height: 600 });
        await page.locator('.plan [data-go="road"]').click();
        await isAt(page, 'road');
        await page.waitForTimeout(1_000);
        assert.equal(await page.locator('#proved .row.open').count(), 1);
        assert.equal(await hiddenLimits(page), 0);
      }),
    );
  }

  for (const [name, guest] of [
    ['on a laptop', LAPTOP],
    ['on a phone', PHONE],
  ] as const) {
    test(`shows ${name} who got paid, with receipts, and leads into that run`, () =>
      visit(`paid ${name}`, guest, async (page) => {
        const headline = page.locator('#headline');
        await press(page, guest, '#slip-sign', 'See who got paid');
        await headline.getByText('Three buyers got 120 XLM back.').waitFor();
        // That much stands there at once. The receipts come a moment later.
        await page.getByRole('link', { name: 'Walk through that run' }).waitFor();
        const links = await linksIn(page, '#register');
        assert.equal(links.length, 14);
        // Nine belong to that run. The others tell of one proof and four sales of another token.
        const others = links.map(hashIn).filter((hash) => !known.has(hash));
        assert.deepEqual(others, [...race.sales.map(({ settled }) => settled), race.proof]);

        // The receipt itself. Testnet does not answer, so it comes from evidence/ and says so.
        await page.goto(links.find((link) => hashIn(link) === paidBack!.hash)!);
        await headline.getByText('40 XLM went back to the buyer.').waitFor();
        assert.match(await page.locator('#register').innerText(), /gives no answer/);
        await page.goBack();

        await press(page, guest, '#register', 'Walk through that run');
        await page.locator('#slip-office[data-phase="after"]').waitFor();
        const slip = await page.locator('#slip-office').innerText();
        assert.ok(slip.includes(BAND), slip);
        await press(page, guest, '#slip-office', 'Do it live instead');
        await page.locator('#slip-office[data-phase="before"]').waitFor();
      }));
  }

  test('leaves the keyboard where it was when it says no', () =>
    visit('no', LAPTOP, async (page) => {
      await page.goto(new URL('token/', address).href);
      await page.getByLabel('What to call it').fill('TRY ME');
      const make = page.getByRole('button', { name: 'Make it' });
      await make.press('Space');
      await page.getByRole('alert').getByText('A name has up to 12 letters and digits').waitFor();
      assert.ok(await make.evaluate((button) => button === document.activeElement));
    }));

  test('is no yes and no no for the listing desk of somebody else', () =>
    visit('desk', LAPTOP, async (page) => {
      await useOurs(page);
      await page.goto(new URL('example/', address).href);
      await page.locator('#step').getByText('Send it to a person').waitFor();
      assert.match(await page.locator('#why').innerText(), /neither a yes nor a no/);
    }));

  test('is asked for what was chosen when somebody comes back to that desk', () =>
    visit('back at the desk', LAPTOP, async (page) => {
      await useOurs(page);
      const cut = page.getByLabel('Cut the line');
      const said = page.locator('#seen').getByText('This is the switch above');
      await page.goto(new URL('example/', address).href);
      await cut.check();
      await said.waitFor();
      await page.goto(address);
      await page.goBack();
      // The browser puts the choice back, but only once the script of the desk has run.
      assert.ok(await cut.isChecked());
      await said.waitFor();
    }));

  test('does not guess about a sale', () =>
    visit('sale', LAPTOP, async (page) => {
      await page.goto(new URL('sale/?28', address).href);
      await page.locator('#headline').getByText('Nobody could look.').waitFor();
      await page.getByRole('button', { name: 'Look again' }).waitFor();
    }));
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

const isAt = (page: Page, stop: string) =>
  page.locator(`#stop-${stop}:not([inert])`).waitFor({ state: 'attached' });

suite('a visitor who turns round', { skip: LIVE }, () => {
  test('gets back to where they were, stop by stop', () =>
    visit('back', LAPTOP, async (page) => {
      await press(page, LAPTOP, '#slip-sign', 'Check in and try it');
      await isAt(page, 'office');
      await page.locator('.plan a[data-go="102"]').click();
      await isAt(page, '102');
      await page.goBack();
      await isAt(page, 'office');
      await page.goBack();
      await isAt(page, 'sign');
      await page.goForward();
      await isAt(page, 'office');
    }));

  test('hears after a reload that the visit starts over', () =>
    visit('reload', LAPTOP, async (page) => {
      await press(page, LAPTOP, '#slip-sign', 'Check in and try it');
      const slip = page.locator('#slip-office');
      assert.doesNotMatch(await slip.innerText(), /loaded again/);
      await press(page, LAPTOP, '#slip-office', STEPS[0]!.button);
      await press(page, LAPTOP, '#slip-office', 'See a recorded run');
      await page.locator('#slip-office[data-phase="after"]').waitFor();
      await page.reload();
      await page.waitForFunction(() => 'ready' in window);
      await isAt(page, 'office');
      assert.match(await slip.innerText(), /The page was loaded again/);
    }));
});

suite('a visitor whose computer takes a nap', { skip: LIVE }, () => {
  test('finds the motel as it was, although the graphics card has forgotten it', () =>
    visit('nap', LAPTOP, async (page) => {
      // The first picture is made with small files. By now it has the large ones.
      await page.waitForFunction(() => 'sharp' in window);
      const again = page.waitForResponse('**/scene/motel-sky.webp');
      await page.evaluate(async () => {
        const gl = document.querySelector<HTMLCanvasElement>('#scene')!.getContext('webgl2')!;
        const card = gl.getExtension('WEBGL_lose_context')!;
        card.loseContext();
        await new Promise((slept) => setTimeout(slept, 500));
        card.restoreContext();
      });
      // The page has let go of its pictures, so it has to get them once more.
      await again;
      await press(page, LAPTOP, '#slip-sign', 'Check in and try it');
      await isAt(page, 'office');
      // Whatever cannot be drawn now would show up as an error.
      await page.waitForTimeout(3_000);
    }));
});

async function boughtAt(net: Net, sale: number): Promise<number> {
  const bought = (await storyOf(net, sale)).find(({ what }) => what === 'bought');
  return Date.parse(bought!.time) / 1000;
}

suite('a visit on testnet', { skip: !LIVE }, () => {
  test('an answer that comes late does not bring back what the visitor has left', () =>
    visit('late', LAPTOP, async (page) => {
      const gone = Promise.withResolvers<void>();
      // What new ones would sell for comes after the rest. Here it waits for the visitor to go.
      await page.route('**/offers?selling=native*', async (route) => {
        await gone.promise;
        await route.continue();
      });
      const slip = page.locator('#slip-103');
      await page.locator('.plan a[data-go="103"]').click();
      await isAt(page, '103');
      await press(page, LAPTOP, '#look', 'AQUA');
      await press(page, LAPTOP, '#slip-103', 'Look at another');
      const answer = page.waitForResponse(/liquidity_pools|offers\?selling=native/);
      gone.resolve();
      await answer;
      await page.waitForTimeout(3_000);
      assert.equal(await slip.getAttribute('data-phase'), 'before');
      assert.match(await slip.innerText(), /This room is for any token of the real network/);
    }));

  test('a yes does not outlive its news', () =>
    visit('old news', LAPTOP, async (page) => {
      const sealed = run.tokens.find((token) => token.startsWith('SEALED:'))!;
      const answer = page.locator('#register').getByText(/^Yes\.$/);
      await page.clock.install();
      await page.goto(new URL(`token/?${sealed.replace(':', '-')}&testnet`, address).href);
      await answer.waitFor();
      // The computer sleeps for eleven minutes. Whoever opens it again must not find that yes.
      await page.clock.fastForward('11:00');
      await page.getByText('That was a while ago.').waitFor();
      assert.equal(await answer.count(), 0);
      await page.clock.setSystemTime(Date.now());
      await page.getByRole('button', { name: 'Look again' }).click();
      await answer.waitFor();
    }));

  test('the listing desk of somebody else gets four answers', () =>
    visit('desk', LAPTOP, async (page) => {
      await useOurs(page);
      await page.goto(new URL('example/', address).href);
      const says = (words: string) => page.locator('#step').getByText(words).waitFor();
      await says('Offer it with a warranty');
      await page.getByLabel('Main market').check();
      await says('Ask for 900 XLM more behind it');
      await page.getByLabel('Cut the line').check();
      await says('Send it to a person');
      await page.getByLabel('Cut the line').uncheck();
      // Its promise was broken. Whether a way in is open to this day depends on the day: the old
      // allowance ends after a while.
      await page.getByLabel('BYBOOK').check();
      const won = 'Somebody has won the 100 XLM of pot 0 with a proof.';
      await page.locator('#why').getByText(won).waitFor();
      await page.getByLabel('OPENED').check();
      await says('Turn it down');
    }));

  test('whoever comes back finds a page that works', () =>
    visit('kept', { ...LAPTOP, comesBack: true }, async (page) => {
      await page.goto(new URL('token/', address).href);
      const make = page.getByRole('button', { name: 'Make it' });
      await make.click();
      await page.locator('#headline').getByText('More TRYME can be made').waitFor();
      await page.evaluate(() => setTimeout(() => history.back()));
      await page.locator('#headline').getByText('Who has a key to your token?').waitFor();
      await page.waitForTimeout(1000);
      assert.ok(await make.isEnabled(), 'the page is still as it was when they left');
      await page.getByText('One moment.').waitFor({ state: 'detached' });
    }));

  test('somebody sells with a warranty, and only one can buy', () =>
    visit('sale', { ...LAPTOP, comesBack: true }, async (page) => {
      const headline = page.locator('#headline');
      const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
      await page.goto(new URL('token/', address).href);
      await click('Make it');
      await headline.getByText('More TRYME can be made').waitFor();
      await page.getByLabel('XLM behind the promise').fill('120');
      const deed = await page.locator('.deed').innerText();
      assert.match(deed, /nobody makes more TRYME, not even you/i);
      assert.match(deed, /120 XLM of the issuer goes into a pot until/);

      // A no in front of the keyboard leaves the keyboard where it was.
      const lock = page.getByRole('button', { name: 'Lock it for good' });
      await lock.press('Enter');
      await page.getByRole('alert').getByText('Type TRYME to go on').waitFor();
      assert.ok(await lock.evaluate((button) => button === document.activeElement));

      await page.getByLabel('Type TRYME to go on').fill('TRYME');
      await click('Lock it for good');
      const locked = headline.getByText('We found no key to TRYME').waitFor();
      const tap = page.getByRole('button', { name: 'Add free test money' });
      // Only if the account of the issuer does not have enough for the pot.
      void tap.click().catch(() => {});
      await locked;
      // What was done is still there, with a receipt for each step.
      const done = page.locator('.row', { hasText: 'TRYME is locked for good.' });
      assert.ok((await done.getByRole('link', { name: 'proof' }).count()) >= 3);
      assert.deepEqual(await tooSmall(page), [], 'the page of the token');
      await page.getByText('10 minutes').click();
      await click('Sell from the account that has all TRYME');
      await headline.getByText('100 TRYME for 50 XLM.').waitFor();

      const number = Number(hashIn(page.url()));
      assert.deepEqual(await tooSmall(page), [], 'the page of the sale');
      const other = await page.context().newPage();
      await other.goto(page.url());
      const buy = (one: Page) =>
        one.getByRole('button', { name: 'Buy with free test money' }).click();
      await buy(other);
      await other.locator('#headline').getByText('40 XLM wait.').waitFor();
      // The button is gone. A keyboard goes on at what has become of it.
      assert.equal(await other.evaluate(() => document.activeElement?.id), 'headline');
      // This page still offers it. Whoever takes that offer must hear that it is gone, and then
      // there must be nothing left to press.
      await buy(page);
      await page
        .getByText('Somebody else was faster and has bought these. You have paid nothing.')
        .waitFor();
      assert.equal(await page.getByRole('button', { name: /^Buy with/ }).count(), 0);
      await page
        .getByText(/^40 XLM wait until .* UTC\.$/)
        .first()
        .waitFor();
      // The page of the token can sell some more, although it was busy when it went to the sale.
      await page.evaluate(() => setTimeout(() => history.back()));
      await headline.getByText('We found no key to TRYME').waitFor();
      const again = page.getByRole('button', { name: 'Sell from the account that has all TRYME' });
      await page.waitForTimeout(1000);
      await again.waitFor();
      assert.ok(await again.isEnabled(), 'the page is still as it was when they left');

      const net = new Net(TESTNET);
      const sale = (await readSale(net, number))!;
      assert.equal(sale.kept, toUnits('40'));
      assert.equal(sale.until - (await boughtAt(net, number)), 600);
    }));

  test('ends with a ledger that says the same as the page', () =>
    visit('live', LAPTOP, async (page) => {
      await walk(page, LAPTOP);
      assert.equal(await page.locator('#proved .row.open').count(), 0);

      const lines = await page.locator('#register li').evaluateAll((all) =>
        all.map((one) => ({
          what: one.firstElementChild!.textContent,
          refused: one.lastElementChild!.textContent === 'refused',
          link: one.querySelector('a')?.href ?? '',
        })),
      );
      assert.notEqual(lines.length, 0, 'a visit without transactions');
      const issuers = new Map<string, string>();
      for (const { what, refused, link } of lines) {
        if (!link) continue; // The network refused it before it got to the ledger.
        const hash = hashIn(link);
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
