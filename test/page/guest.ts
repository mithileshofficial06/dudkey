/** Somebody who opens the page in a real browser, and where that page is. */

import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { after, before } from 'node:test';
import {
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  type Page,
  type Route,
  chromium,
} from 'playwright-core';
import { type PreviewServer, preview } from 'vite';
import { MAINNET, TESTNET } from '../../src/network.ts';

export const LIVE = process.env.LIVE === '1';
/** Pictures of whatever went wrong. */
const PICTURES = 'test-results';
const NETWORKS = [TESTNET, MAINNET].flatMap(({ rpc, horizon, friendbot = '' }) =>
  [...rpc, horizon, friendbot].filter(Boolean).map((server) => new URL(server).host),
);

export interface Guest {
  /** Prevents that somebody gets by with a mouse who has none. */
  by: 'mouse' | 'touch' | 'keyboard';
  options: BrowserContextOptions;
  /** The browser cannot draw in 3D. */
  no3D?: boolean;
  /**
   * Their browser keeps a page as they left it, like most do. For the others it is a new one each
   * time, because `page.goBack` never ends with a page that was kept.
   */
  comesBack?: boolean;
  /** Without a motel the page is one long read. */
  flat?: boolean;
  /** What becomes of the files of the motel on a bad line. */
  line?: (route: Route) => Promise<void>;
  /** What the guest does before the motel is there. */
  early?: (page: Page) => Promise<void>;
}

export const LAPTOP: Guest = { by: 'mouse', options: { viewport: { width: 1280, height: 720 } } };
export const PHONE: Guest = {
  by: 'touch',
  options: {
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  },
};
export const KEYBOARD: Guest = { by: 'keyboard', options: LAPTOP.options, no3D: true, flat: true };

let server: PreviewServer | undefined;
export let address = process.env.PAGE ?? '';

before(async () => {
  if (address) return;
  server = await preview({ configFile: 'web/vite.config.ts', preview: { port: 0 } });
  address = server.resolvedUrls!.local[0]!;
});
after(() => server?.close());

/** What somebody would have seen where it got stuck: a picture, and the words that matter. */
async function keep(page: Page, name: string): Promise<void> {
  const telling = '#headline, [role=alert], [role=status], .signing, .log li, .late';
  const words = await page.locator(telling).filter({ visible: true }).allInnerTexts();
  const lines = words.map((what) => what.replace(/\s+/g, ' ').trim()).filter(Boolean);
  console.log([`${name} got stuck at ${page.url()}`, ...lines].join('\n    '));
  mkdirSync(PICTURES, { recursive: true });
  await page.screenshot({ path: `${PICTURES}/${name}.png`, timeout: 20_000 });
}

/** Opens the page as that guest, and closes it again. Nothing may go wrong in between. */
export async function visit(name: string, guest: Guest, stay: (page: Page) => Promise<void>) {
  const trouble: string[] = [];
  let browser: Browser | undefined;
  let context: BrowserContext | undefined;
  try {
    browser = await chromium.launch({
      channel: process.env.CHANNEL ?? 'chrome',
      ...(guest.comesBack && { ignoreDefaultArgs: ['--disable-back-forward-cache'] }),
      // Computers without a graphics card draw the motel with their processor.
      args: guest.no3D ? ['--disable-3d-apis'] : ['--enable-unsafe-swiftshader'],
    });
    context = await browser.newContext(guest.options);
    // For all of its tabs, also those that a test opens later.
    context.setDefaultTimeout(LIVE ? 180_000 : 60_000);
    const page = await context.newPage();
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
    for (const [at, page] of (context?.pages() ?? []).entries()) {
      await keep(page, at === 0 ? name : `${name}, tab ${at + 1}`).catch(() => {});
    }
    throw error;
  } finally {
    await browser?.close();
  }
}

/** How many pixels of "What to know first" are behind the buttons of the last slip. */
export async function hiddenLimits(page: Page): Promise<number> {
  const foot = (await page.locator('#slip-road .foot').boundingBox())!;
  const last = (await page.locator('.limits li').last().boundingBox())!;
  return Math.max(0, Math.round(last.y + last.height - foot.y));
}

/** Smaller than this, and a finger hits the one beside it. Links in the middle of a text may be. */
const FINGER = 24;

/** What somebody can press on a page, and is too small for that. Words in a sentence do not count. */
export const tooSmall = (page: Page): Promise<string[]> =>
  page
    .locator(
      'button:not(.word), summary, label:has([type=radio], [type=checkbox]), .choices a, .leaks a, .board a, .log a, ' +
        '.plan a, .letterhead a',
    )
    .filter({ visible: true })
    .evaluateAll(
      (all, least) =>
        all.flatMap((one) => {
          const { width, height } = one.getBoundingClientRect();
          const words = one.textContent!.replace(/\s+/g, ' ').trim();
          const size = `${Math.round(width)}x${Math.round(height)}`;
          return Math.min(width, height) < least - 0.5 ? [`${words}: ${size}`] : [];
        }),
      FINGER,
    );

/** Presses a button the way this guest can. */
export async function press(page: Page, { by }: Guest, slip: string, words: string): Promise<void> {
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
