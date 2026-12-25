/** The badge inside somebody else's page. It reads the ledger each time and leads to the token. */

import { badge, noBadge } from '../../src/badge.ts';
import { inspect } from '../../src/report.ts';
import { parseAddress, parseToken } from '../../src/token.ts';
import { asked, netOf } from './nets.ts';
import { $ } from './parts.ts';

const place = $<HTMLAnchorElement>('#badge');
place.href = `../token/${location.search}`;

async function look(): Promise<string> {
  const { text, network, spenders } = asked();
  const token = parseToken(text);
  const report = await inspect(await netOf(token, network), token, spenders.map(parseAddress));
  return badge(report);
}

// An empty place could mean anything, so the badge also says when nobody could look.
const svg = await look().catch((error: Error) => noBadge(error.message));
place.replaceChildren(new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement);
