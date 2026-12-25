/** The badge inside somebody else's page. It reads the ledger each time and leads to the token. */

import { badge } from '../../src/badge.ts';
import { inspect } from '../../src/report.ts';
import { parseToken } from '../../src/token.ts';
import { asked, netOf } from './nets.ts';
import { $ } from './parts.ts';

const place = $<HTMLAnchorElement>('#badge');
place.href = `../token/${location.search}`;
try {
  const { text, testnet } = asked();
  const token = parseToken(text);
  const report = await inspect(await netOf(token, testnet), token);
  const svg = new DOMParser().parseFromString(badge(report), 'image/svg+xml');
  place.replaceChildren(svg.documentElement);
} catch (error) {
  // An empty badge says nothing wrong.
  place.ariaLabel = `Dudkey: ${(error as Error).message}`;
}
