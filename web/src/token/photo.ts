/** The room on the left. Its door, its window and its neon say how things are. */

import { $ } from '../parts.ts';
import still from './still.json' with { type: 'json' };

export interface Look {
  /** The lamps are on. Without them somebody is still looking for the switch. */
  lit?: boolean;
  /** Somebody can still get in. */
  ajar?: boolean;
  /** There is money in the window. */
  money?: boolean;
  /** What the neon says. */
  neon?: 'vacancy' | 'no vacancy';
}

const frame = $('#frame');
const headline = $('#headline');
const painted = frame.querySelector('text')!;

/** The wall between door and window has this much room for a name, in pixels of the picture. */
const WALL = { wide: 176, high: 205 };

for (const [name, place] of Object.entries(still.pieces)) {
  const { style } = frame.querySelector<HTMLElement>(`.${name}`)!;
  for (const [side, share] of Object.entries(place)) style.setProperty(side, `${share}%`);
}

export function show({ lit = true, ajar = false, money = false, neon }: Look): void {
  const on = { lit, ajar, money, vacancy: neon !== undefined, no: neon === 'no vacancy' };
  for (const [name, value] of Object.entries(on)) frame.classList.toggle(`is-${name}`, value);
}

/** Paints the name of the token where other rooms have their number. */
export function paint(code: string): void {
  painted.textContent = code;
  // Letters are as high as the wall allows, or as wide.
  painted.style.fontSize = '100px';
  const { width } = painted.getBBox();
  const size = Math.min(WALL.high / 0.72, (100 * WALL.wide) / Math.max(width, 1));
  painted.style.fontSize = `${size.toFixed(1)}px`;
}

/** Writes on the sky, as large as it fits above the neon. */
export function say(text: string): void {
  headline.textContent = text;
  fit();
}

function fit(): void {
  for (let size = 17; size > 6; size -= 0.5) {
    headline.style.fontSize = `${size}cqw`;
    const { scrollHeight, clientHeight, scrollWidth, clientWidth } = headline;
    if (scrollHeight <= clientHeight && scrollWidth <= clientWidth) break;
  }
}

new ResizeObserver(fit).observe(headline);
void document.fonts.ready.then(() => {
  fit();
  if (painted.textContent) paint(painted.textContent);
});
