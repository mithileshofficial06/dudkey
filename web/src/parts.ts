/** Small pieces that the pages are made of. */

import { pretty } from '../../src/amount.ts';
import { receiptAt } from './places.ts';

type Child = string | Node;

export const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
}

export const away = (href: string, text: string) =>
  el('a', { href, target: '_blank', rel: 'noopener' }, text);

/** One line in a log: what happened, and where to look it up. */
export function line(what: string, { ok, link }: { ok: boolean; link?: string }): HTMLElement {
  const word = ok ? 'done' : 'refused';
  const end = link ? away(link, ok ? 'proof' : 'refused') : el('span', {}, word);
  if (!ok) end.className = 'no';
  return el('li', {}, el('span', {}, what), end);
}

export const waiting = (what: string) =>
  el('li', { className: 'waits' }, el('span', {}, what), el('span', {}, ''));

/** For answers that take seconds. It says so if the network has a bad minute and they take longer. */
export function reading(what: string): HTMLElement {
  const item = waiting(what);
  const words = 'This takes longer than usual. The network is slow right now, and we keep asking.';
  item.firstElementChild!.after(el('span', { className: 'late' }, words));
  return item;
}

/**
 * What went wrong, and `hint`: what that means for whoever reads it. An error with a hash comes from
 * something that was sent, see `Unheard` in src/network.ts. Then nobody knows what it means.
 */
export function trouble(error: unknown, hint = ''): Child[] {
  const { message, hash } = error as Error & { hash?: string };
  const said = el('span', { className: 'duds' }, `${message}. `);
  if (!hash) return [said, hint];
  return [said, 'Look at ', away(receiptAt(hash), 'its receipt'), ' before you try again.'];
}

/** The same as a line in a log. */
export const sorry = (error: unknown, hint = ''): HTMLElement =>
  el('li', { className: 'none' }, el('span', { role: 'alert' }, ...trouble(error, hint)));

/**
 * Turns buttons and fields off until the function that it returns is called. What stands in a field
 * has to be what gets signed, so nobody may change it on the way there. Whatever is off loses the
 * focus, and whoever has pressed it with a key would have to start at the top of the page again.
 */
export function hold(...controls: (HTMLButtonElement | HTMLInputElement)[]): () => void {
  const pressed = controls.find((control) => control === document.activeElement);
  for (const control of controls) control.disabled = true;
  return () => {
    for (const control of controls) control.disabled = false;
    if (nobodyHasFocus()) pressed?.focus({ preventScroll: true });
  };
}

const nobodyHasFocus = () => [document.body, null].includes(document.activeElement as HTMLElement);

/**
 * Writes a sheet anew. What somebody has just pressed goes away with the old one. Then they go on at
 * the headline, which says what has become of it. As long as nobody has pressed anything, it stays.
 */
export function rewrite(sheet: HTMLElement, ...rows: HTMLElement[]): void {
  sheet.replaceChildren(...rows);
  if (!nobodyHasFocus() || !navigator.userActivation?.hasBeenActive) return;
  $('#headline').focus({ preventScroll: true });
}

/** Text to take along, with a button that copies it. */
export function copied(label: string, text: string): HTMLElement {
  const box = el('textarea', { readOnly: true, rows: 3, value: text, spellcheck: false });
  box.onfocus = () => box.select();
  const button = el('button', { className: 'plain', type: 'button', ariaLive: 'polite' }, 'Copy');
  button.onclick = async () => {
    box.focus({ preventScroll: true });
    await navigator.clipboard?.writeText(text).then(
      () => (button.textContent = 'Copied'),
      () => {}, // It is selected, so the visitor can copy it by hand.
    );
  };
  return el('div', { className: 'copied' }, el('label', {}, label, box), button);
}

/** A large amount without its small change. But 999,999.9999999 is not 999,999. */
export function rounded(units: bigint): string {
  const change = units % 10n ** 7n;
  return pretty(units > 10n ** 10n && change < 9_900_000n ? units - change : units);
}

export function change(element: HTMLElement, text: string): void {
  if (element.textContent === text) return;
  element.textContent = text;
  element.classList.remove('changed');
  // Reading the width makes the browser notice that the class was gone.
  void element.offsetWidth;
  element.classList.add('changed');
}
