/**
 * Reads the whole mainnet ledger once and lists every locked token of which more
 * can still be made.
 *
 * The network has no list of allowances, so no scanner can tell what an issuer
 * allowed weeks ago. A history archive holds the complete ledger, though: about
 * 5 GB, in files called buckets. This script collects candidates from all of them,
 * see ledger.ts, and then asks the network which ones are true today.
 *
 * Contracts that nobody used for months are in files of their own, the hot archive.
 * Whoever pays for it can use them again, so they count. The entries that matter here
 * look the same in both kinds of files.
 *
 * Last it reads what the teams of larger tokens promise on their websites, see websites.ts.
 *
 *   node scripts/census.ts [number of buckets, for a quick try]
 *
 * Nothing is stored on disk except the result, data/mainnet-census.json.
 */

import { readFile, writeFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { Asset } from '@stellar/stellar-sdk';
import { fromUnits, toUnits } from '../src/amount.ts';
import type { Census, Told } from '../src/census.ts';
import { type AccountEntry, MAINNET, Net, accountKey, sleep } from '../src/network.ts';
import { type Way, find, supplyOf, workingSigners } from '../src/find.ts';
import { Ledger, nameOf } from './ledger.ts';
import { ask } from './websites.ts';

const ARCHIVE = 'https://history.stellar.org/prd/core-live/core_live_001';
const AT_ONCE = 4;
/** With so many holders a token counts as one that people have to trust. */
const MANY = 100;
/** How many of the largest locked tokens to name. */
const LARGEST = 100;
/** How many names to keep that others may borrow. */
const NAMES = 500;
/** So much XLM could be in a pot. */
const POTS = [100, 1_000, 10_000, 100_000, 1_000_000];
/** Websites are asked side by side, because thousands of them are gone. */
const SITES_AT_ONCE = 100;

const file = new URL('../data/mainnet-census.json', import.meta.url);
/** The count before this one. It knows what the websites said that do not answer now. */
const last: Census = JSON.parse(await readFile(file, 'utf8'));

const ledger = new Ledger(process.argv[2] ? 22 : 27);
const read = { entries: 0, bytes: 0 };

/** Every entry in a bucket has its length in front, with the highest bit set. */
async function readBucket(hash: string): Promise<void> {
  const path = `${hash.slice(0, 2)}/${hash.slice(2, 4)}/${hash.slice(4, 6)}`;
  const response = await fetch(`${ARCHIVE}/bucket/${path}/bucket-${hash}.xdr.gz`);
  if (!response.ok || !response.body) throw new Error(`bucket ${hash}: ${response.status}`);
  const stream = Readable.fromWeb(response.body as never).pipe(
    createGunzip({ chunkSize: 1 << 20 }),
  );
  let rest = Buffer.alloc(0);
  let bytes = 0;
  let entries = 0;
  for await (const chunk of stream as AsyncIterable<Buffer>) {
    bytes += chunk.length;
    const buffer = rest.length ? Buffer.concat([rest, chunk]) : chunk;
    let at = 0;
    while (at + 4 <= buffer.length) {
      const end = at + 4 + (buffer.readUInt32BE(at) & 0x7fffffff);
      if (end > buffer.length) break;
      ledger.read(buffer.subarray(at + 4, end));
      entries++;
      at = end;
    }
    rest = Buffer.from(buffer.subarray(at));
  }
  if (rest.length) throw new Error(`bucket ${hash} ends too early`);
  read.bytes += bytes;
  read.entries += entries;
}

async function again<T>(what: string, task: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await task();
    } catch (error) {
      if (attempt === 6) throw error;
      console.log(`${what}: ${(error as Error).message}, trying again`);
      await sleep(3000 * attempt);
    }
  }
}

async function inParallel<T>(
  items: T[],
  workers: number,
  task: (item: T, index: number) => Promise<void>,
) {
  let next = 0;
  await Promise.all(
    Array.from({ length: workers }, async () => {
      while (next < items.length) {
        const index = next++;
        await task(items[index]!, index);
      }
    }),
  );
}

const state = await (await fetch(`${ARCHIVE}/.well-known/stellar-history.json`)).json();
const buckets: string[] = [...state.currentBuckets, ...state.hotArchiveBuckets]
  .flatMap((level: { curr: string; snap: string }) => [level.curr, level.snap])
  .filter((hash: string) => !/^0+$/.test(hash));
const chosen = [...new Set(buckets)].slice(0, Number(process.argv[2] ?? Infinity));
console.log(`ledger ${state.currentLedger}: ${chosen.length} buckets`);

const started = Date.now();
let done = 0;
for (const hash of chosen) {
  // Reading a bucket twice after an error only finds the same things again.
  await again(`bucket ${hash.slice(0, 8)}`, () => readBucket(hash));
  const minutes = ((Date.now() - started) / 60_000).toFixed(1);
  const size = (read.bytes / 1e9).toFixed(2);
  console.log(
    `${++done}/${chosen.length} buckets, ${size} GB read, ${read.entries} entries, ${minutes} min`,
  );
}

const holders = new Map([...ledger.tokens].map(([token, count]) => [nameOf(token), count]));
const issuerIn = (name: string) => name.split(':')[1]!;
const issuers = [...new Set([...holders.keys()].map(issuerIn))];
console.log(`${holders.size} tokens of ${issuers.length} issuers`);

/** What the network says about each issuer right now. */
const net = new Net(MAINNET);
const locked = new Set<string>();
const gone = new Set(issuers);
/** The websites that issuers name on the ledger. */
const sites = new Map<string, string>();
const batches = Array.from({ length: Math.ceil(issuers.length / 200) }, (_, n) =>
  issuers.slice(n * 200, (n + 1) * 200),
);
await inParallel(batches, AT_ONCE, async (batch) => {
  const { entries } = await again('issuers', () =>
    net.ask((server) => server.getLedgerEntries(...batch.map(accountKey))),
  );
  for (const { val } of entries) {
    if (val.type !== 'account') continue;
    const account = val.value.toJson() as unknown as AccountEntry & { home_domain: string };
    gone.delete(account.account_id);
    if (account.home_domain) sites.set(account.account_id, account.home_domain);
    if (workingSigners(account).length === 0) locked.add(account.account_id);
  }
});

/** Tokens of locked issuers that something may still make, and their old spenders. */
const suspects = new Map<string, Set<string>>();
const suspect = (name: string, spender?: string) => {
  if (!locked.has(issuerIn(name))) return;
  const spenders = suspects.get(name) ?? new Set<string>();
  if (spender) spenders.add(spender);
  suspects.set(name, spenders);
};
for (const offer of ledger.offers) suspect(nameOf(offer));
for (const name of ledger.admins.keys()) suspect(name);
for (const [contract, from, spender] of ledger.allowances.values()) {
  const name = ledger.contracts.get(contract);
  if (name?.endsWith(`:${from}`)) suspect(name, spender);
}
console.log(`${locked.size} locked, ${gone.size} gone, ${suspects.size} tokens to look at`);

const leaking: { token: string; holders: number; supply: bigint; ways: Way[] }[] = [];
await inParallel([...suspects], 2, async ([name, spenders]) => {
  const [code, issuer] = name.split(':') as [string, string];
  const token = new Asset(code, issuer);
  const { ways } = await again(name, () => find(net, token, [...spenders]));
  if (ways.length === 0) return;
  const supply = await again(name, () => supplyOf(net, token));
  leaking.push({ token: name, holders: holders.get(name) ?? 0, supply, ways });
});

/** How many tokens have at least so many holders, and what became of their issuers. */
const bySize = [1, 10, 100, 1000].map((atLeast) => {
  const tokens = [...holders].filter(([, count]) => count >= atLeast).map(([name]) => name);
  const among = (set: Set<string>) => tokens.filter((name) => set.has(issuerIn(name))).length;
  return {
    holdersAtLeast: atLeast,
    tokens: tokens.length,
    locked: among(locked),
    gone: among(gone),
  };
});

const trusted = [...holders].filter(([, count]) => count >= MANY).map(([name]) => name);
const withSite = trusted.filter((name) => sites.has(issuerIn(name)));
const bySite = Map.groupBy(withSite, (name) => sites.get(issuerIn(name))!);
/** How many websites have a file, how many have none, and why the others did not answer. */
const outcomes = new Map<string, number>();
const promises: Told[] = [];
let named = 0;
await inParallel([...bySite], SITES_AT_ONCE, async ([site, names]) => {
  const asked = await ask(site, names, last.promised);
  outcomes.set(asked.outcome, (outcomes.get(asked.outcome) ?? 0) + 1);
  promises.push(...asked.promises);
  named += asked.named;
});
console.log(`${promises.length} promises on ${bySite.size} websites`, outcomes);
/** A promise on a website can go away again. A pot cannot. */
const stillThere = new Set(promises.map(({ token }) => token));
const withdrawn = [...last.promised, ...(last.withdrawn ?? [])].flatMap(
  ({ token, site, kind, most, readAt }) =>
    holders.get(token)! >= MANY && !stillThere.has(token)
      ? [{ token, site, kind, most, readAt }]
      : [],
);

const promised: (Census['promised'][number] & { holders: number })[] = [];
await inParallel(promises, 2, async (told) => {
  const [code, issuer] = told.token.split(':') as [string, string];
  const supply = await again(told.token, () => supplyOf(net, new Asset(code, issuer)));
  promised.push({
    ...told,
    holders: holders.get(told.token)!,
    supply: fromUnits(supply),
    locked: locked.has(issuer),
  });
});

/** Tokens of which nobody can make more. Anybody can put money on that. */
const open = new Set(leaking.map(({ token }) => token));
const loot = new Map([...ledger.loot].map(([token, xlm]) => [nameOf(token), xlm]));
const byHolders = [...holders].sort(([, a], [, b]) => b - a);
const closed = byHolders
  .filter(([name]) => locked.has(issuerIn(name)) && !open.has(name))
  .map(([token, count]) => ({ token, holders: count, loot: loot.get(token) ?? 0n }));
const known = closed.filter(({ holders }) => holders >= MANY);

/** The token that most accounts hold, for each name. Capitals make no other name of it. */
const names: NonNullable<Census['names']> = {};
for (const [token, count] of byHolders) {
  names[token.split(':')[0]!.toUpperCase()] ??= { token, holders: count };
  if (Object.keys(names).length === NAMES) break;
}

const result = {
  network: 'mainnet',
  ledger: state.currentLedger,
  readAt: new Date().toISOString(),
  buckets: chosen.length,
  bytesRead: read.bytes,
  entriesRead: read.entries,
  issuers: issuers.length,
  lockedIssuers: locked.size,
  /** Deleted accounts. Whoever has the old key can pay for the account and is back. */
  goneIssuers: gone.size,
  tokens: bySize,
  tokenContracts: ledger.contracts.size,
  tokensWithAnotherAdmin: ledger.admins.size,
  allowancesOfAnyKind: ledger.allowances.size,
  leaking: leaking.sort((a, b) => b.holders - a.holders),
  /**
   * The largest tokens with a locked issuer and no way left. `loot` is the XLM that waited for
   * new units on the network's own markets. A pot should be worth more than that.
   */
  largest: closed.slice(0, LARGEST),
  /** For how many tokens like these, with a hundred holders or more, such a pot is enough. */
  pots: {
    holdersAtLeast: MANY,
    tokens: known.length,
    enough: POTS.map((xlm) => ({
      xlm,
      tokens: known.filter(({ loot }) => loot < toUnits(String(xlm))).length,
    })),
  },
  names,
  /** How the promises were found: of `tokens`, so many name a website, and so on. */
  websites: {
    holdersAtLeast: MANY,
    tokens: trusted.length,
    withWebsite: withSite.length,
    websites: bySite.size,
    answered: outcomes.get('has a file') ?? 0,
    described: named,
  },
  promised: promised.sort((a, b) => b.holders - a.holders),
  withdrawn,
};
/** No amount is in units here. They are in tokens, or in XLM. */
const text = JSON.stringify(
  result,
  (_, value) => (typeof value === 'bigint' ? fromUnits(value) : value),
  2,
);
console.log(text);
await writeFile(file, `${text}\n`);
