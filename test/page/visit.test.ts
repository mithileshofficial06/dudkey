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
import { mkdirSync } from 'node:fs';
import { after, before, suite, test } from 'node:test';
import {
  type Browser,
  type BrowserContextOptions,
  type Page,
  type Route,
  chromium,
} from 'playwright-core';
import { type PreviewServer, preview } from 'vite';
import run from '../../evidence/testnet-run.json' with { type: 'json' };
import { toUnits } from '../../src/amount.ts';
import { supplyOf } from '../../src/find.ts';
import { MAINNET, Net, TESTNET } from '../../src/network.ts';
import { SUPPLY } from '../../src/rooms.ts';
import { storyOf } from '../../src/story.ts';
import { parseToken } from '../../src/token.ts';
import { readSale } from '../../src/warranty.ts';
import { STEPS, type StepId } from '../../web/src/steps.ts';

const LIVE = process.env.LIVE === '1';
const PUBLISHED = 'https://mithileshofficial06.github.io/dudkey/';
/** Pictures of whatever went wrong. */
const PICTURES = 'test-results';
const NETWORKS = [TESTNET, MAINNET].flatMap(({ rpc, horizon, friendbot = '' }) =>
  [...rpc, horizon, friendbot].filter(Boolean).map((server) => new URL(server).host),
);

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

interface Guest {
  /** Prevents that somebody gets by with a mouse who has none. */
  by: 'mouse' | 'touch' | 'keyboard';
  options: BrowserContextOptions;
  /** Without 3D the page is one long read. */
  flat?: boolean;
  /** What becomes of the files of the motel on a bad line. */
  line?: (route: Route) => Promise<void>;
  /** What the guest does before the motel is there. */
  early?: (page: Page) => Promise<void>;
}

let server: PreviewServer | undefined;
let address = process.env.PAGE ?? '';

before(async () => {
  if (address) return;
  server = await preview({ configFile: 'web/vite.config.ts', preview: { port: 0 } });
  address = server.resolvedUrls!.local[0]!;
});
after(() => server?.close());

/** Opens the page as that guest, and closes it again. Nothing may go wrong in between. */
async function visit(name: string, guest: Guest, stay: (page: Page) => Promise<void>) {
  const trouble: string[] = [];
  let browser: Browser | undefined;
  let page: Page | undefined;
  try {
    browser = await chromium.launch({
      channel: process.env.CHANNEL ?? 'chrome',
      // Computers without a graphics card draw the motel with their processor.
      args: guest === KEYBOARD ? ['--disable-3d-apis'] : ['--enable-unsafe-swiftshader'],
    });
    const context = await browser.newContext(guest.options);
    page = await context.newPage();
    page.setDefaultTimeout(LIVE ? 180_000 : 60_000);
    page.on('pageerror', (error) => trouble.push(String(error)));
    page.on('console', (message) => {
      const about = `${message.location().url} ${message.text()}`;
      // Any server of the network has a bad minute. The page has to get through all the same.
      const theirs = NETWORKS.some((host) => about.includes(host));
      const slow = guest.line && about.includes('/scene/');
      if (message.type() === 'error' && !theirs && !slow) trouble.push(message.text());
    });
    if (!LIVE) {
      await context.route(
        (url) => NETWORKS.includes(url.host),
        (route) => route.abort('internetdisconnected'),
      );
    }
    if (guest.line) await context.route('**/scene/**', guest.line);
    await page.goto(address);
    await guest.early?.(page);
    await page.waitForFunction(() => 'ready' in window);
    const flat = await page.evaluate(() => document.documentElement.classList.contains('flat'));
    assert.equal(flat, guest.flat ?? false, 'whether there is a motel in 3D');
    await stay(page);
    assert.deepEqual(trouble, []);
  } catch (error) {
    mkdirSync(PICTURES, { recursive: true });
    await page?.screenshot({ path: `${PICTURES}/${name}.png` }).catch(() => {});
    throw error;
  } finally {
    await browser?.close();
  }
}

/** Presses a button the way this guest can. */
async function press(page: Page, { by }: Guest, slip: string, words: string): Promise<void> {
  const button = page.locator(slip).locator('button, a').getByText(words, { exact: true });
  if (by === 'mouse') return button.click();
  if (by === 'touch') return button.tap();
  await button.waitFor();
  for (let tabs = 0; tabs < 60; tabs++) {
    if (await button.evaluate((one) => one === document.activeElement)) {
      return page.keyboard.press('Enter');
    }
    await page.keyboard.press('Tab');
  }
  assert.fail(`The key Tab does not lead to "${words}"`);
}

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

const day = (time: string) =>
  new Date(time).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

const LAPTOP: Guest = { by: 'mouse', options: { viewport: { width: 1280, height: 720 } } };
const PHONE: Guest = {
  by: 'touch',
  options: {
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  },
};
const KEYBOARD: Guest = { by: 'keyboard', options: LAPTOP.options, flat: true };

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
        const links = await linksIn(page, '#register');
        assert.equal(links.length, 9);
        for (const link of links) assert.ok(known.has(hashIn(link)), link);

        // The receipt itself. Testnet does not answer, so it comes from evidence/ and says so.
        await page.goto(links.find((link) => hashIn(link) === paidBack!.hash)!);
        await headline.getByText('40 XLM went back to the buyer.').waitFor();
        assert.match(await page.locator('#register').innerText(), /gives no answer/);
        await page.goBack();

        await press(page, guest, '#register', 'Walk through that run');
        await page.locator('#slip-office[data-phase="after"]').waitFor();
        const slip = await page.locator('#slip-office').innerText();
        assert.match(slip, new RegExp(`Recorded on ${day(run.ranAt)}`, 'i'));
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
      await page.getByLabel('BYBOOK').check();
      await says('Turn it down');
    }));

  test('somebody sells with a warranty, and only one can buy', () =>
    visit('sale', LAPTOP, async (page) => {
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
      await page.getByText('10 minutes').click();
      await click('Sell from the account that has all TRYME');
      await headline.getByText('100 TRYME for 50 XLM.').waitFor();

      const number = Number(hashIn(page.url()));
      const other = await page.context().newPage();
      await other.goto(page.url());
      const buy = (one: Page) =>
        one.getByRole('button', { name: 'Buy with free test money' }).click();
      await buy(other);
      await other.locator('#headline').getByText('40 XLM wait.').waitFor();
      // The button is gone. A keyboard goes on at what has become of it.
      assert.equal(await other.evaluate(() => document.activeElement?.id), 'headline');
      // This page still offers it. Whoever takes that offer must hear that it is gone.
      await buy(page);
      await page.getByText('Somebody has bought it already. Nothing was paid.').waitFor();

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
