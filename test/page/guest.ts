/** Opens the page in a real browser, the way different guests do. */

import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { after, before } from 'node:test';
import {
  type Browser,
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
  /** Without a motel the page is one long read. */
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
export async function visit(name: string, guest: Guest, stay: (page: Page) => Promise<void>) {
  const trouble: string[] = [];
  let browser: Browser | undefined;
  let page: Page | undefined;
  try {
    browser = await chromium.launch({
      channel: process.env.CHANNEL ?? 'chrome',
      // Computers without a graphics card draw the motel with their processor.
      args: guest.no3D ? ['--disable-3d-apis'] : ['--enable-unsafe-swiftshader'],
    });
    const context = await browser.newContext(guest.options);
    page = await context.newPage();
    page.setDefaultTimeout(LIVE ? 180_000 : 60_000);
    page.on('pageerror', (error) => trouble.push(String(error)));
    page.on('console', (message) => {
      const { url } = message.location();
      const cutOff =
        !LIVE &&
        URL.canParse(url) &&
        (NETWORKS.includes(new URL(url).host) || (guest.line && url.includes('/scene/')));
      if (message.type() === 'error' && !cutOff) trouble.push(message.text());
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
