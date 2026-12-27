/** Where our own pages are. They link to each other, also from below /dudkey/ on GitHub Pages. */

const below = /\/(token|list|wallet|receipt|sale|payout|badge)\/(index\.html)?$/.test(
  location.pathname,
);
const root = new URL(below ? '../' : './', location.origin + location.pathname);

const at = (path: string) => new URL(path, root).href;

/** The motel, at one of its stops. */
export const motelAt = (where: string) => at(where);

/** Says in words what a transaction did. An explorer shows the same in numbers. */
export const receiptAt = (hash: string) => at(`receipt/?${hash}`);

/** A sale with a warranty, for whoever has its link. */
export const saleAt = (number: number) => at(`sale/?${number}`);

/** `name` is CODE:ISSUER. */
export const tokenAt = (name: string, network: string) =>
  at(`token/?${name.replace(':', '-')}&${network}`);

/** All of these at once. */
export const listAt = (names: string[]) =>
  at(`list/?${names.map((name) => name.replace(':', '-')).join('&')}`);

/** The tokens that wallets call verified, and of which more can be made. */
export const walletAt = () => at('wallet/');

/** Files that lie beside the pages. Others can load them too. */
export const fileAt = (name: string) => at(name);

/**
 * Goes to another page once the work on this one is done. Browsers keep a page as it was, with its
 * buttons off, and show that to whoever comes back. But the ledger says something else by then, so
 * the page starts anew.
 */
export function goTo(href: string): void {
  addEventListener('pageshow', ({ persisted }) => {
    if (persisted) location.reload();
  });
  location.assign(href);
}

export const REPO = 'https://github.com/mithileshofficial06/dudkey';
