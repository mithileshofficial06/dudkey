/**
 * Picks out of the raw ledger what the count needs. The ledger lies in files called buckets, the
 * newest first, and they also keep outdated copies of entries. Where something is added up, only
 * the newest copy counts. All the rest are candidates, and the network is asked about them later.
 *
 * There are many millions of entries, so this looks at the bytes where they are. Their order is
 * that of https://github.com/stellar/stellar-xdr
 */

import { StrKey, scValToNative, xdr } from '@stellar/stellar-sdk';

/** What an entry of a bucket can be. Those of the hot archive use the same numbers. */
const [LIVE, DEAD, NEW] = [0, 1, 2];
const [TRUSTLINE, OFFER, POOL, CONTRACT_DATA] = [1, 2, 5, 6];
/** An account takes four bytes for its kind and 32 for its key. */
const ACCOUNT = 36;

export class Ledger {
  /** Tokens as "issuer|code", and how many accounts hold some. */
  readonly tokens = new Map<string, number>();
  /** Units of XLM that wait for each token on the network's own markets, see src/market.ts. */
  readonly loot = new Map<string, bigint>();
  /** Tokens that an offer of their own issuer makes, or made. */
  readonly offers = new Set<string>();
  /** The built-in contracts of classic tokens: contract to "CODE:ISSUER". */
  readonly contracts = new Map<string, string>();
  /** Tokens whose contract obeys somebody other than the issuer. */
  readonly admins = new Map<string, string>();
  /** contract, from, spender */
  readonly allowances = new Map<string, [string, string, string]>();
  /** The keys of all trustlines, offers and pools so far. */
  readonly #seen: Seen;

  /** Has room for 2 ** `bits` keys. */
  constructor(bits: number) {
    this.#seen = new Seen(bits);
  }

  /** One entry of a bucket. The checks go from cheap to costly. */
  read(entry: Buffer): void {
    const kind = entry.readInt32BE(0);
    if (kind === DEAD) {
      const what = entry.readInt32BE(4);
      if (what === TRUSTLINE || what === OFFER || what === POOL) this.#seen.add(entry.subarray(8));
    }
    if (kind !== LIVE && kind !== NEW) return;
    switch (entry.readInt32BE(8)) {
      case TRUSTLINE:
        return this.#trustline(entry);
      case OFFER:
        return this.#offer(entry);
      case POOL:
        return this.#pool(entry);
      case CONTRACT_DATA:
        return this.#contractData(entry);
    }
  }

  #trustline(entry: Buffer): void {
    const asset = 12 + ACCOUNT;
    const token = tokenAt(entry, asset);
    if (!token) return;
    const balance = after(entry, asset);
    if (!this.#seen.add(entry.subarray(12, balance))) return;
    if (entry.readBigInt64BE(balance) <= 0n) return;
    this.tokens.set(token, (this.tokens.get(token) ?? 0) + 1);
  }

  #offer(entry: Buffer): void {
    const selling = 12 + ACCOUNT + 8;
    const isNewest = this.#seen.add(entry.subarray(12, selling));
    const token = tokenAt(entry, selling);
    if (token) {
      if (token.startsWith(entry.toString('latin1', 16, 48))) this.offers.add(token);
    } else if (isNewest) this.#wait(entry, selling + 4, 0);
  }

  #pool(entry: Buffer): void {
    const kind = 12 + 32;
    if (!this.#seen.add(entry.subarray(12, kind))) return;
    // XLM comes first, if it is one of the two. In front of the amounts is the fee.
    const first = kind + 4;
    if (!tokenAt(entry, first)) this.#wait(entry, first + 4, 4);
  }

  /** Adds up XLM for the token at `asset`. The amount comes a `gap` after it. */
  #wait(entry: Buffer, asset: number, gap: number): void {
    const token = tokenAt(entry, asset);
    if (!token) return;
    const xlm = entry.readBigInt64BE(after(entry, asset) + gap);
    this.loot.set(token, (this.loot.get(token) ?? 0n) + xlm);
  }

  #contractData(entry: Buffer): void {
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
      this.allowances.set(allowance.join(), allowance);
    } else if (data.val.type === 'scvContractInstance') {
      let name = '';
      let admin = '';
      for (const { key, val } of data.val.value.storage ?? []) {
        const word = scValToNative(key);
        if (word === 'METADATA') name = scValToNative(val).name;
        if (word?.[0] === 'Admin') admin = scValToNative(val);
      }
      if (!name.includes(':')) return;
      this.contracts.set(contract, name);
      if (admin && !name.endsWith(admin)) this.admins.set(name, admin);
    }
  }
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

/** Where a token ends that starts at `asset`. Its code has room for four letters, or for twelve. */
const after = (entry: Buffer, asset: number) =>
  asset + 4 + (entry.readInt32BE(asset) === 1 ? 4 : 12) + ACCOUNT;

/** "issuer|code" the way people write it, CODE:ISSUER. */
export function nameOf(token: string): string {
  const issuer = StrKey.encodeEd25519PublicKey(Buffer.from(token.slice(0, 32), 'latin1'));
  return `${token.slice(33)}:${issuer}`;
}

/** A list of two that starts with the word "Allowance". */
const ALLOWANCE = Buffer.from(
  `${'00000010'}${'00000001'}${'00000002'}${'0000000f'}${'00000009'}416c6c6f77616e6365`,
  'hex',
);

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
