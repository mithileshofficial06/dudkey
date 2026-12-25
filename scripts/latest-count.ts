/**
 * The page has the count of last Sunday, and this repository an older one. So before the
 * page is built again, or the next count starts, this takes over the one that is on the page,
 * if it is newer.
 *
 *   node scripts/latest-count.ts <address of the published count>
 */

import { readFile, writeFile } from 'node:fs/promises';
import { type Census, summary } from '../src/census.ts';

const [address] = process.argv.slice(2);
if (!address) throw new Error('Which address?');
const file = new URL('../data/mainnet-census.json', import.meta.url);
const ours: Census = JSON.parse(await readFile(file, 'utf8'));

try {
  const answer = await fetch(address, { cache: 'no-store' });
  if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
  const text = await answer.text();
  const published: Census = JSON.parse(text);
  const told = summary(published); // Stops here if it is something else.
  if (published.ledger > ours.ledger) {
    await writeFile(file, text);
    console.log(`Took over the count of ${told.day}, ledger ${published.ledger}`);
  } else
    console.log(`Ours is from ${summary(ours).day}, ledger ${ours.ledger}. That is the newest`);
} catch (error) {
  // The page does not have to wait for this.
  console.log(`No count on the page: ${(error as Error).message}`);
}
