/**
 * Reads the whole mainnet ledger once and lists every locked token of which more
 * can still be made.
 *
 * The network has no list of allowances, so no scanner can tell what an issuer
 * allowed weeks ago. A history archive holds the complete ledger, though: about
 * 5 GB, in files called buckets. Buckets also keep outdated copies of entries.
 * This script collects candidates from all of them, and then asks the network
 * which ones are true today.
 *
 * Contracts that nobody used for months are in files of their own, the hot archive.
 * Whoever pays for it can use them again, so they count. The entries that matter here
 * look the same in both kinds of files.
 *
 * Last it reads what the teams of larger tokens say about themselves, in the stellar.toml of
 * their websites. Some of them turn away whole data centres, and GitHub has its computers in
 * those. A website that does not answer has taken nothing back, so what it said last counts.
 *
 *   node scripts/census.ts [number of buckets, for a quick try]
 *
 * Nothing is stored on disk except the result, data/mainnet-census.json.
 */

import { Resolver } from 'node:dns/promises';
import { mkdir, writeFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { Asset, StellarToml, StrKey, scValToNative, xdr } from '@stellar/stellar-sdk';
import last from '../data/mainnet-census.json' with { type: 'json' };
import { fromUnits, toUnits } from '../src/amount.ts';
import { type AccountEntry, MAINNET, Net, accountKey, sleep } from '../src/network.ts';
import { type Way, find, supplyOf, workingSigners } from '../src/find.ts';

const ARCHIVE = 'https://history.stellar.org/prd/core-live/core_live_001';
const AT_ONCE = 4;
/** With so many holders a token counts as one that people have to trust. */
const MANY = 100;
/** The network has no room for more of any token. Whoever promises that promises nothing. */
const MOST_OF_ALL = 922_337_203_685;
/** Websites are asked side by side, because thousands of them are gone. */
const SITES_AT_ONCE = 100;
/** There is no such name, or no such file. What was in it once does not count any more. */
const GONE = /ENOTFOUND|ENODATA|status code 4(04|10)/;
/** It turns us away, or nobody can read the file. Asking again does not help. */
const REFUSED = /status code 4[01]\d|invalid/i;

/** Remembers a great many keys by their 64-bit hashes. */
class Seen {
  readonly #mask: number;
  readonly #high: Uint32Array;
  readonly #low: Uint32Array;

  constructor(bits: number) {
    this.#mask = 2 ** bits - 1;
    this.#high = new Uint32Array(2 ** bits);
    this.#low = new Uint32Array(2 ** bits);
  }

  /** Returns false if the bytes were added before. */
  add(bytes: Buffer): boolean {
    let high = 0x9e3779b9;
    let low = 0x85ebca6b;
    for (let at = 0; at < bytes.length; at += 4) {
      const word = bytes.readInt32BE(at);
      high = Math.imul(high ^ word, 0xcc9e2d51);
      high ^= high >>> 15;
      low = Math.imul(low + word, 0x1b873593);
      low ^= low >>> 13;
    }
    low = Math.imul(low ^ (high >>> 7), 0xe6546b64) >>> 0 || 1; // Zero means an empty slot.
    high >>>= 0;
    for (let slot = high & this.#mask; ; slot = (slot + 1) & this.#mask) {
      if (this.#low[slot] === 0) {
        this.#high[slot] = high;
        this.#low[slot] = low;
        return true;
      }
      if (this.#low[slot] === low && this.#high[slot] === high) return false;
    }
  }
}

const seen = {
  entries: 0,
  bytes: 0,
  trustlines: new Seen(process.argv[2] ? 22 : 27),
  /** Tokens as "issuer|code", and how many accounts hold some. */
  tokens: new Map<string, number>(),
  /** Tokens that an offer of their own issuer makes, or made. */
  offers: new Set<string>(),
  /** The built-in contracts of classic tokens: contract to "CODE:ISSUER". */
  contracts: new Map<string, string>(),
  /** Tokens whose contract obeys somebody other than the issuer. */
  admins: new Map<string, string>(),
  /** contract, from, spender */
  allowances: new Map<string, [string, string, string]>(),
};

/** One bucket entry. The checks go from cheap to costly: there are many millions. */
function read(entry: Buffer): void {
  const kind = entry.readInt32BE(0);
  if (kind === 1 && entry.readInt32BE(4) === 1) seen.trustlines.add(entry.subarray(8)); // Deleted.
  if (kind !== 0 && kind !== 2) return;
  switch (entry.readInt32BE(8)) {
    case 1:
      return readTrustline(entry);
    case 2:
      return readOffer(entry);
    case 6:
      return readContractData(entry);
  }
}

function readTrustline(entry: Buffer): void {
  const token = tokenAt(entry, 48);
  if (!token) return;
  const balance = 48 + (entry.readInt32BE(48) === 1 ? 44 : 52);
  if (!seen.trustlines.add(entry.subarray(12, balance))) return; // An outdated copy.
  if (entry.readBigInt64BE(balance) > 0n) seen.tokens.set(token, (seen.tokens.get(token) ?? 0) + 1);
}

function readOffer(entry: Buffer): void {
  const token = tokenAt(entry, 12 + 36 + 8);
  if (token?.startsWith(entry.toString('latin1', 16, 48))) seen.offers.add(token);
}

/** An asset as "issuer|code", with the issuer as raw bytes. XLM and pool shares have none. */
function tokenAt(entry: Buffer, asset: number): string | undefined {
  const kind = entry.readInt32BE(asset);
  if (kind !== 1 && kind !== 2) return undefined;
  const code = asset + 4;
  const issuer = code + (kind === 1 ? 4 : 12) + 4;
  const name = entry.toString('latin1', code, issuer - 4).replace(/\0+$/, '');
  return `${entry.toString('latin1', issuer, issuer + 32)}|${name}`;
}

/** A list of two that starts with the word "Allowance". */
const ALLOWANCE = Buffer.from(
  `${'00000010'}${'00000001'}${'00000002'}${'0000000f'}${'00000009'}416c6c6f77616e6365`,
  'hex',
);

function readContractData(entry: Buffer): void {
  if (entry.readInt32BE(16) !== 1) return; // Only contracts, which have 32 bytes of address.
  const key = 20 + 32;
  if (entry.length < key + 16) return;
  const isAllowance = entry.subarray(key, key + ALLOWANCE.length).equals(ALLOWANCE);
  const isTokenContract =
    entry.readInt32BE(key) === 20 && // The entry that says what a contract is,
    entry.readInt32BE(key + 8) === 19 &&
    entry.readInt32BE(key + 12) === 1; // here the one that is built into the network.
  if (!isAllowance && !isTokenContract) return;

  const { value } = xdr.BucketEntry.fromXdr(entry) as { value: xdr.LedgerEntry };
  const { value: data } = value.data as { value: xdr.ContractDataEntry };
  const contract = StrKey.encodeContract(entry.subarray(20, 52));
  if (isAllowance) {
    const parts = scValToNative(data.key)[1];
    if (typeof parts?.from !== 'string' || typeof parts.spender !== 'string') return;
    const allowance: [string, string, string] = [contract, parts.from, parts.spender];
    seen.allowances.set(allowance.join(), allowance);
  } else if (data.val.type === 'scvContractInstance') {
    let name = '';
    let admin = '';
    for (const { key, val } of data.val.value.storage ?? []) {
      const word = scValToNative(key);
      if (word === 'METADATA') name = scValToNative(val).name;
      if (word?.[0] === 'Admin') admin = scValToNative(val);
    }
    if (!name.includes(':')) return;
    seen.contracts.set(contract, name);
    if (admin && !name.endsWith(admin)) seen.admins.set(name, admin);
  }
}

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
      read(buffer.subarray(at + 4, end));
      entries++;
      at = end;
    }
    rest = Buffer.from(buffer.subarray(at));
  }
  if (rest.length) throw new Error(`bucket ${hash} ends too early`);
  seen.bytes += bytes;
  seen.entries += entries;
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

/** Node says in a short code what went wrong. */
type Coded = Error & { code?: string };

const dns = new Resolver({ timeout: 3000, tries: 3 });
/** Why websites did not answer, and how many of them. */
const silent = new Map<string, number>();

/** What a team says about its tokens in the stellar.toml of its website. */
async function tomlOf(site: string): Promise<StellarToml.Api.StellarToml | 'gone' | 'silent'> {
  for (let attempt = 1; ; attempt++) {
    try {
      // Without this, the names that are gone hold up the others. Node looks up four at a time.
      await dns.resolve4(new URL(`https://${site}`).hostname);
      const options = { timeout: 15_000, allowedRedirects: 3 };
      return await StellarToml.Resolver.resolve(site, options);
    } catch (error) {
      const { message, code, cause } = error as Coded & { cause?: Coded };
      if (GONE.test(message)) return 'gone';
      if (attempt === 3 || REFUSED.test(message)) {
        const why = code ?? cause?.code ?? message.split(/ - |: /)[0]!;
        silent.set(why, (silent.get(why) ?? 0) + 1);
        return 'silent';
      }
      await sleep(4000 * attempt);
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
  const size = (seen.bytes / 1e9).toFixed(2);
  console.log(
    `${++done}/${chosen.length} buckets, ${size} GB read, ${seen.entries} entries, ${minutes} min`,
  );
}

const nameOf = (token: string) => {
  const issuer = StrKey.encodeEd25519PublicKey(Buffer.from(token.slice(0, 32), 'latin1'));
  return `${token.slice(33)}:${issuer}`;
};
const holders = new Map([...seen.tokens].map(([token, count]) => [nameOf(token), count]));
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
for (const offer of seen.offers) suspect(nameOf(offer));
for (const name of seen.admins.keys()) suspect(name);
for (const [contract, from, spender] of seen.allowances.values()) {
  const name = seen.contracts.get(contract);
  if (name?.endsWith(`:${from}`)) suspect(name, spender);
}
console.log(`${locked.size} locked, ${gone.size} gone, ${suspects.size} tokens to look at`);

const leaking: { token: string; holders: number; supply: string; ways: Way[] }[] = [];
await inParallel([...suspects], 2, async ([name, spenders]) => {
  const [code, issuer] = name.split(':') as [string, string];
  const token = new Asset(code, issuer);
  const { ways } = await again(name, () => find(net, token, [...spenders]));
  if (ways.length === 0) return;
  const supply = String(await again(name, () => supplyOf(net, token)));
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
/** Tokens whose own team says that there will never be more than so many, see SEP-1. */
const promises = new Map<string, { site: string; most: string; readAt: string }>();
const now = new Date().toISOString();
let answered = 0;
await inParallel([...bySite], SITES_AT_ONCE, async ([site, names]) => {
  const file = await tomlOf(site);
  if (file === 'gone') return;
  if (file === 'silent') {
    const before = last.promised.filter((one) => one.site === site && names.includes(one.token));
    for (const one of before) promises.set(one.token, one);
    return;
  }
  answered++;
  for (const { code, issuer, fixed_number, max_number } of [file.CURRENCIES ?? []].flat()) {
    const name = `${code}:${issuer}`;
    const most = Number(fixed_number ?? max_number);
    if (!names.includes(name) || !(most > 0 && most < MOST_OF_ALL)) continue;
    promises.set(name, { site, most: fromUnits(toUnits(most.toFixed(7))), readAt: now });
  }
});
const kept = [...promises.values()].filter((one) => one.readAt !== now).length;
console.log(`${answered} of ${bySite.size} websites have a file. The silent ones:`, silent);
console.log(`${promises.size} promises, ${kept} of them from earlier counts`);

/** Both amounts are in tokens here, not in units. */
const promised: {
  token: string;
  holders: number;
  site: string;
  most: string;
  supply: string;
  locked: boolean;
  readAt: string;
}[] = [];
await inParallel([...promises], 2, async ([name, { site, most, readAt }]) => {
  const [code, issuer] = name.split(':') as [string, string];
  const supply = fromUnits(await again(name, () => supplyOf(net, new Asset(code, issuer))));
  promised.push({
    token: name,
    holders: holders.get(name)!,
    site,
    most,
    supply,
    locked: locked.has(issuer),
    readAt,
  });
});

const result = {
  network: 'mainnet',
  ledger: state.currentLedger,
  readAt: now,
  buckets: chosen.length,
  bytesRead: seen.bytes,
  entriesRead: seen.entries,
  issuers: issuers.length,
  lockedIssuers: locked.size,
  /** Deleted accounts. Whoever has the old key can pay for the account and is back. */
  goneIssuers: gone.size,
  tokens: bySize,
  tokenContracts: seen.contracts.size,
  tokensWithAnotherAdmin: seen.admins.size,
  allowancesOfAnyKind: seen.allowances.size,
  leaking: leaking.sort((a, b) => b.holders - a.holders),
  websites: { holdersAtLeast: MANY, named: bySite.size, answered },
  promised: promised.sort((a, b) => b.holders - a.holders),
};
const text = JSON.stringify(
  result,
  (_, value) => (typeof value === 'bigint' ? String(value) : value),
  2,
);
console.log(text);
const folder = new URL('../data/', import.meta.url);
await mkdir(folder, { recursive: true });
await writeFile(new URL('mainnet-census.json', folder), `${text}\n`);
