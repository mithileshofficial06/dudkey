/** Money as a bar: its parts are as long as they are large. */

import { pretty } from '../../src/amount.ts';
import { el } from './parts.ts';

export interface Part {
  /** In units of XLM. */
  xlm: bigint;
  /** What becomes of it, in a few words. */
  words: string | (string | Node)[];
  /** `stays` is with a contract for now, `gone` with somebody for good. */
  kind: 'gone' | 'stays' | 'back';
}

export function bar(parts: Part[]): HTMLElement {
  return el(
    'ul',
    { className: 'bar' },
    ...parts.map(({ xlm, words, kind }) => {
      const part = el(
        'li',
        { className: kind },
        el('b', {}, `${pretty(xlm)} XLM`),
        ...[words].flat(),
      );
      part.style.flexGrow = String(Number(xlm));
      return part;
    }),
  );
}
