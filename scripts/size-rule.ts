/**
 * How long does the answer to "is this pot large enough" stay true? A pot has to hold more than new
 * units would sell for, and that changes with every offer. This asks for the hundred closed tokens
 * with the most holders again and again, and keeps what it saw in evidence/size-rule.json.
 *
 *     node scripts/size-rule.ts 12 15     twelve rounds, one every fifteen minutes
 */

import { readFile, writeFile } from 'node:fs/promises';
import { pretty } from '../src/amount.ts';
import type { Census } from '../src/census.ts';
import { marketOf } from '../src/market.ts';
import { MAINNET, Net, sleep } from '../src/network.ts';
import { parseToken } from '../src/token.ts';

const FILE = new URL('../evidence/size-rule.json', import.meta.url);
const [rounds = 12, minutes = 15] = process.argv.slice(2).map(Number);
const census: Census & { largest: { token: string; holders: number }[] } = JSON.parse(
  await readFile(new URL('../data/mainnet-census.json', import.meta.url), 'utf8'),
);

/** Whole XLM. Nothing, if nobody could tell. */
type Seen = { xlm: number; pool: number; largest: number } | null;
const tokens = census.largest.map(({ token, holders }) => ({ token, holders, seen: [] as Seen[] }));
const readAt: string[] = [];
const net = new Net(MAINNET);
const whole = (units: bigint) => Number(units / 10_000_000n);

for (let round = 1; round <= rounds; round++) {
  const started = Date.now();
  readAt.push(new Date(started).toISOString());
  const left = tokens.map((_, at) => at);
  const reader = async () => {
    for (let at = left.pop(); at !== undefined; at = left.pop()) {
      const { token, seen } = tokens[at]!;
      seen[round - 1] = await marketOf(net, parseToken(token)).then(
        ({ xlm, pool, largest }) => ({
          xlm: whole(xlm),
          pool: whole(pool),
          largest: whole(largest),
        }),
        () => null,
      );
    }
  };
  await Promise.all(Array.from({ length: 4 }, reader));
  // Whatever happens to this computer later, these rounds are kept.
  await writeFile(FILE, `${JSON.stringify({ network: 'mainnet', readAt, tokens })}\n`);
  const lost = tokens.filter(({ seen }) => seen[round - 1] === null).length;
  const all = tokens.reduce((sum, { seen }) => sum + (seen[round - 1]?.xlm ?? 0), 0);
  console.log(`${readAt.at(-1)}  ${pretty(BigInt(all) * 10_000_000n)} XLM, ${lost} without answer`);
  if (round < rounds) await sleep(started + minutes * 60_000 - Date.now());
}
