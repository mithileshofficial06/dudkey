/** Where our own pages are. They link to each other, also from below /dudkey/ on GitHub Pages. */

const below = /\/(token|list|receipt|sale|payout|badge)\/(index\.html)?$/.test(location.pathname);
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

export const REPO = 'https://github.com/mithileshofficial06/dudkey';
