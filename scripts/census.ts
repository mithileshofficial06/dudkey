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
 *   node scripts/census.ts [number of buckets, for a quick try]
 *
 * Nothing is stored on disk except the result, data/mainnet-census.json.
 */

import { writeFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { Asset, StrKey, scValToNative, xdr } from '@stellar/stellar-sdk';
import { MAINNET, Net, sleep } from '../src/network.ts';
import {
  type AccountEntry,
  type Way,
  accountKey,
  find,
  supplyOf,
  workingSigners,
} from '../src/find.ts';

const ARCHIVE = 'https://history.stellar.org/prd/core-live/core_live_001';
const AT_ONCE = 4;

const seen = {
  entries: 0,
  bytes: 0,
  /** Tokens that somebody holds or held, as "issuer|code", and how many did. */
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
  if (kind !== 0 && kind !== 2) return; // Only entries that exist, not the deleted ones.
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
  const stream = Readable.fromWeb(response.body as never).pipe(createGunzip({ chunkSize: 1 << 20 }));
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

async function inParallel<T>(items: T[], workers: number, task: (item: T, index: number) => Promise<void>) {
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
const buckets: string[] = state.currentBuckets
  .flatMap((level: { curr: string; snap: string }) => [level.curr, level.snap])
  .filter((hash: string) => !/^0+$/.test(hash));
const chosen = [...new Set(buckets)].slice(0, Number(process.argv[2] ?? Infinity));
console.log(`ledger ${state.currentLedger}: ${chosen.length} buckets`);

const started = Date.now();
let done = 0;
await inParallel(chosen, AT_ONCE, async (hash) => {
  // Reading a bucket twice after an error only finds the same things again.
  await again(`bucket ${hash.slice(0, 8)}`, () => readBucket(hash));
  const minutes = ((Date.now() - started) / 60_000).toFixed(1);
  const size = (seen.bytes / 1e9).toFixed(2);
  console.log(`${++done}/${chosen.length} buckets, ${size} GB read, ${seen.entries} entries, ${minutes} min`);
});

const nameOf = (token: string) => {
  const issuer = StrKey.encodeEd25519PublicKey(Buffer.from(token.slice(0, 32), 'latin1'));
  return `${token.slice(33)}:${issuer}`;
};
const holders = new Map([...seen.tokens].map(([token, count]) => [nameOf(token), count]));
const issuers = [...new Set([...holders.keys()].map((name) => name.split(':')[1]!))];
console.log(`${holders.size} tokens of ${issuers.length} issuers`);

/** What the network says about each issuer right now. */
const net = new Net(MAINNET);
const locked = new Set<string>();
const gone = new Set(issuers);
const batches = Array.from({ length: Math.ceil(issuers.length / 200) }, (_, n) =>
  issuers.slice(n * 200, (n + 1) * 200),
);
await inParallel(batches, AT_ONCE, async (batch) => {
  const { entries } = await again('issuers', () =>
    net.server.getLedgerEntries(...batch.map(accountKey)),
  );
  for (const { val } of entries) {
    if (val.type !== 'account') continue;
    const account = val.value.toJson() as unknown as AccountEntry;
    gone.delete(account.account_id);
    if (workingSigners(account).length === 0) locked.add(account.account_id);
  }
});

/** Tokens of locked issuers that something may still make, and their old spenders. */
const suspects = new Map<string, Set<string>>();
const suspect = (name: string, spender?: string) => {
  if (!locked.has(name.split(':')[1]!)) return;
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

const result = {
  network: 'mainnet',
  ledger: state.currentLedger,
  readAt: new Date().toISOString(),
  buckets: chosen.length,
  bytesRead: seen.bytes,
  entriesRead: seen.entries,
  tokens: holders.size,
  issuers: issuers.length,
  lockedIssuers: locked.size,
  /** Deleted accounts. Whoever has the old key can pay for the account and is back. */
  goneIssuers: gone.size,
  tokensOfLockedIssuers: [...holders.keys()].filter((name) => locked.has(name.split(':')[1]!)).length,
  tokensOfGoneIssuers: [...holders.keys()].filter((name) => gone.has(name.split(':')[1]!)).length,
  tokenContracts: seen.contracts.size,
  tokensWithAnotherAdmin: seen.admins.size,
  allowancesOfAnyKind: seen.allowances.size,
  leaking: leaking.sort((a, b) => b.holders - a.holders),
};
await writeFile(
  new URL('../data/mainnet-census.json', import.meta.url),
  `${JSON.stringify(result, (_, value) => (typeof value === 'bigint' ? String(value) : value), 2)}\n`,
);
console.log({ ...result, leaking: result.leaking.length });
