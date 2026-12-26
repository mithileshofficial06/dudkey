/** Small pieces that the pages are made of. */

import { pretty } from '../../src/amount.ts';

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

export function sorry(error: unknown, hint: string): HTMLElement {
  const said = el('span', { className: 'duds', role: 'alert' }, `${(error as Error).message}. `);
  return el('li', { className: 'none' }, el('span', {}, said, hint));
}

/**
 * Lets somebody press a button again. The browser forgets where a guest with a keyboard was as
 * soon as a button is off, so this also takes them back to it.
 */
export function release(button: HTMLButtonElement): void {
  button.disabled = false;
  const { activeElement: at } = document;
  if (!at || at === document.body) button.focus({ preventScroll: true });
}

/** Text to take along, with a button that copies it. */
export function copied(label: string, text: string): HTMLElement {
  const box = el('textarea', { readOnly: true, rows: 3, value: text, spellcheck: false });
  box.onfocus = () => box.select();
  const button = el('button', { className: 'plain', type: 'button' }, 'Copy');
  button.onclick = async () => {
    box.focus({ preventScroll: true });
    await navigator.clipboard?.writeText(text).then(
      () => (button.textContent = 'Copied'),
      () => {}, // It is selected, so the visitor can copy it by hand.
    );
  };
  return el('div', { className: 'copied' }, el('label', {}, label, box), button);
}

/** A large amount without its small change. */
export const rounded = (units: bigint) =>
  pretty(units > 10n ** 10n ? units - (units % 10n ** 7n) : units);

export function change(element: HTMLElement, text: string): void {
  if (element.textContent === text) return;
  element.textContent = text;
  element.classList.remove('changed');
  // Reading the width makes the browser notice that the class was gone.
  void element.offsetWidth;
  element.classList.add('changed');
}
