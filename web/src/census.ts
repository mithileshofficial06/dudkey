/** The last count of mainnet. It is made every week, and lies beside the pages as a file. */

import { type Census, summary } from '../../src/census.ts';

/** The folder of the front page. This code may run inside somebody else's page. */
const HOME = import.meta.url.replace(/((assets|src)\/)?[^/]*$/, '');

let last: Promise<Census> | undefined;

export function lastCount(): Promise<Census> {
  last ??= fetch(`${HOME}census.json`)
    .then((answer) => answer.json())
    .catch((error: unknown) => {
      // Whoever needs it next asks again.
      last = undefined;
      throw error;
    });
  return last;
}

/** Puts its numbers on the billboard. The page came with those of an earlier one. */
export async function recount(): Promise<void> {
  const told = summary(await lastCount());
  // The sentences are about several tokens.
  if (Number(told.selling) < 2) return;
  for (const place of document.querySelectorAll<HTMLElement>('[data-count]')) {
    place.textContent = told[place.dataset.count as keyof typeof told];
  }
}
