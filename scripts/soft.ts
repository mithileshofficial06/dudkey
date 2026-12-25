/**
 * Makes the two soft pictures of the motel that one sees until the real one has arrived, from
 * the page itself. They are so small that they come with the styles.
 *
 *     npm run build:web && node scripts/soft.ts
 *
 * CHANNEL names a browser, as for `npm run test:page`.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { type Page, chromium } from 'playwright-core';
import { preview } from 'vite';

const TO = 'web/src/soft';

interface Shot {
  name: string;
  /** The size of the page, and whether it is a phone. */
  size: [width: number, height: number];
  phone: boolean;
  /** Where the headline hangs, in parts of the page. The page writes it by itself. */
  words: { left: number; right: number; bottom: number };
}
const SHOTS: Shot[] = [
  // Wider than most windows, so that there is something left and right.
  {
    name: 'wide',
    size: [1944, 810],
    phone: false,
    words: { left: 0.52, right: 0.88, bottom: 0.43 },
  },
  {
    name: 'tall',
    size: [390, 844],
    phone: true,
    words: { left: 0.03, right: 0.97, bottom: 0.235 },
  },
];

const server = await preview({ configFile: 'web/vite.config.ts', preview: { port: 0 } });
const browser = await chromium.launch({
  channel: process.env.CHANNEL ?? 'chrome',
  args: ['--enable-unsafe-swiftshader'],
});
mkdirSync(TO, { recursive: true });
for (const shot of SHOTS) {
  const [width, height] = shot.size;
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: shot.phone });
  await page.goto(server.resolvedUrls!.local[0]!);
  await page.waitForFunction(() => 'ready' in window);
  // Until all lamps are on.
  await page.waitForTimeout(4_000);
  await page.addStyleTag({ content: 'body > :not(#scene) { opacity: 0 !important }' });
  await page.waitForTimeout(500);
  const picture = await soften(page, await page.screenshot(), shot);
  writeFileSync(`${TO}/${shot.name}.webp`, picture);
  console.log(shot.name, picture.length, 'bytes');
  await page.close();
}
await browser.close();
await server.close();

/** So few points that no edge is left, and then enough again that nobody sees the points. */
async function soften(page: Page, picture: Buffer, { size, words }: Shot): Promise<Buffer> {
  const url = await page.evaluate(
    async ({ url, size: [width, height], words }) => {
      const image = new Image();
      image.src = url;
      await image.decode();
      const draw = (from: CanvasImageSource, wide: number, high: number) => {
        const canvas = document.createElement('canvas');
        canvas.width = wide;
        canvas.height = high;
        const pen = canvas.getContext('2d')!;
        pen.imageSmoothingQuality = 'high';
        pen.drawImage(from, 0, 0, wide, high);
        return { canvas, pen };
      };
      const few = Math.sqrt(1_700 / (width * height));
      const [wide, high] = [Math.round(width * few), Math.round(height * few)];
      // By halves, so that every point of the picture counts.
      let now = draw(image, width, height);
      while (now.canvas.width > wide * 4) {
        now = draw(now.canvas, now.canvas.width >> 1, now.canvas.height >> 1);
      }
      const { canvas, pen } = draw(now.canvas, wide, high);
      // Sky instead of the letters: from what is left of them to what is right of them.
      const [left, right] = [Math.floor(words.left * wide), Math.ceil(words.right * wide)];
      const sky = pen.getImageData(0, 0, wide, Math.round(words.bottom * high));
      for (let y = 0; y < sky.height; y++) {
        for (let x = left + 1; x < right; x++) {
          for (let part = 0; part < 3; part++) {
            const at = (x: number) => sky.data[(y * wide + Math.min(x, wide - 1)) * 4 + part]!;
            const way = (x - left) / (right - left);
            sky.data[(y * wide + x) * 4 + part] = at(left) * (1 - way) + at(right) * way;
          }
        }
      }
      pen.putImageData(sky, 0, 0);
      return draw(canvas, wide * 3, high * 3).canvas.toDataURL('image/webp', 0.62);
    },
    { url: `data:image/png;base64,${picture.toString('base64')}`, size, words },
  );
  return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
}
