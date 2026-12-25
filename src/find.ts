/** Finds every way in which more of a token can still be made. */

import {
  Address,
  type Asset,
  Contract,
  type Transaction,
  type rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';
import { pretty, toUnits } from './amount.ts';
import { spendersAt } from './census.ts';
import { type AccountEntry, type Net, accountKey, sleep } from './network.ts';
import { contractOf, issuerOf } from './token.ts';

/** An allowance dies after this many ledgers at the latest, about 180 days. */
const LONGEST_ALLOWANCE = 3_110_400;
/** One request for events looks at this many ledgers at most. */
const LEDGERS_PER_REQUEST = 10_000;
/** What Horizon puts on one page. */
const RECORDS_PER_PAGE = 200;
/** A transaction can read 200 accounts and balances. One of them is the token itself. */
export const HOLDERS_AT_ONCE = 199;

export type Way =
  /** Enough keys still count to make units, or to give that right to others. */
  | { way: 'sign'; signers: Signer[]; need: number }
  /** The account is gone. Once somebody pays for it again, its old key counts again. */
  | { way: 'reopen' }
  /** The token's contract obeys somebody else, who can make units. */
  | { way: 'admin'; who: string }
  /** An open offer of the issuer. It makes units for whoever accepts it. */
  | { way: 'offer'; id: string; amount: bigint; wants: string; price: string }
  /** Somebody may still take units from the issuer, which makes them. */
  | { way: 'allowance'; spender: string; amount: bigint; until: number };

/** A way in plain words. */
export function inWords(way: Way): string {
  switch (way.way) {
    case 'sign': {
      const { length } = way.signers;
      if (length === 1) return 'one key can still sign for the issuer';
      return `${length} signers still count for the issuer, who needs a weight of ${way.need}`;
    }
    case 'reopen':
      return 'the issuer account was deleted, and its old key can open it again';
    case 'admin':
      return `its contract obeys ${way.who}`;
    case 'offer': {
      const wants = way.wants.split(':')[0];
      const price = way.price.replace(/\.?0+$/, '');
      return `an open offer makes ${pretty(way.amount)} more for ${price} ${wants} each`;
    }
    case 'allowance':
      return `${way.spender} may make ${pretty(way.amount)} more, until ledger ${way.until}`;
  }
}

export interface Signer {
  key: string;
  kind: 'key' | 'transaction signed in advance' | 'secret word';
  weight: number;
}

export interface Findings {
  /** The ledger at which this was true. */
  ledger: number;
  ways: Way[];
  /**
   * The network does not keep a list of allowances. This is false if one from
   * before `allowancesSince` may still be alive without showing up here.
   */
  complete: boolean;
  allowancesSince: number;
  /** Whether the token's contract is on the ledger. Anybody may put it there. */
  hasContract: boolean;
  /** Whether the network still remembers everything since the issuer was made. */
  young: boolean;
  /** Whether nobody can hold the token before its issuer has said yes. */
  approves: boolean;
}

/** `spenders` are addresses that may have an allowance from long ago. */
export async function find(net: Net, token: Asset, spenders: string[] = []): Promise<Findings> {
  const issuer = issuerOf(token);
  const { census } = net.network;
  const known = census ? spendersAt(census, `${token.getCode()}:${issuer}`) : [];
  const { account, contract, ledger } = await readIssuer(net, token);
  // All that follows has to be at least as new as this. If the issuer was locked by then,
  // it could not allow or offer anything since, and nothing can hide between two servers.
  const [offers, recent] = await Promise.all([
    readOffers(net, token, ledger),
    recentSpenders(net, token, ledger),
  ]);
  const [allowances, young] = await Promise.all([
    readAllowances(net, token, [...recent.spenders, ...known, ...spenders], ledger),
    isYounger(net, issuer, recent.since),
  ]);

  const ways: Way[] = [];
  const signers = account ? workingSigners(account.entry) : [];
  if (!account) ways.push({ way: 'reopen' });
  else if (signers.length > 0) {
    ways.push({ way: 'sign', signers, need: leastWeight(account.entry) });
  }
  if (contract?.admin && contract.admin !== issuer) {
    ways.push({ way: 'admin', who: contract.admin });
  }
  ways.push(...offers, ...allowances);

  // A lock is older than the last change of its account. If that is long ago, all that
  // was ever allowed is dead by now. And a census reads every allowance there is. If the
  // lock is older than that, nobody could allow anything since.
  const locked = account && signers.length === 0 ? account.changed : ledger;
  const quiet = ledger - locked > LONGEST_ALLOWANCE;
  const counted = census !== undefined && locked <= census.ledger;
  return {
    ledger,
    ways,
    complete: young || quiet || counted,
    allowancesSince: recent.since,
    hasContract: contract !== undefined,
    young,
    approves: account !== undefined && (account.entry.flags & 1) !== 0,
  };
}

/** How much weight it takes to pay with an account, or to change its rules until that works. */
function leastWeight(account: AccountEntry): number {
  const [, , medium, high] = weights(account);
  return Math.max(1, Math.min(medium, high));
}

/** How much weight a contract wants to see behind the word of an account. */
export function wordWeight(account: AccountEntry): number {
  const [, , medium] = weights(account);
  return Math.max(1, medium);
}

/** How much weight it takes to change everything about an account. */
export function fullWeight(account: AccountEntry): number {
  return Math.max(1, ...weights(account).slice(2));
}

/** How much weight a transaction of ours needs from its account. */
export function needs(account: AccountEntry, { operations }: Transaction): number {
  const [, low, medium, high] = weights(account);
  // New signers and new weights take the high one. Payments, offers and calls take the medium.
  const each = operations.map(({ type }) => (type === 'setOptions' ? high : medium));
  return Math.max(1, low, ...each);
}

/** Whoever can sign for an account. Nobody, if all of them together weigh too little. */
export function workingSigners(account: AccountEntry): Signer[] {
  const [own] = weights(account);
  const signers = [{ key: account.account_id, weight: own }, ...account.signers].filter(
    ({ weight }) => weight > 0,
  );
  const total = signers.reduce((sum, { weight }) => sum + weight, 0);
  if (total < leastWeight(account)) return [];
  return signers.map(({ key, weight }) => ({ key, kind: KINDS[key[0]!] ?? 'key', weight }));
}

const KINDS: Record<string, Signer['kind']> = {
  T: 'transaction signed in advance',
  X: 'secret word',
};

/** The weight of the account's own key, then what a low, medium and high operation needs. */
function weights({ thresholds }: AccountEntry) {
  return [0, 2, 4, 6].map((at) => parseInt(thresholds.slice(at, at + 2), 16)) as Four;
}

type Four = [number, number, number, number];

export const HALF_XLM = 5_000_000n;

/** XLM that an account cannot give away: its reserve, and what its offers promise. */
export function tiedUp({ num_sub_entries, ext }: AccountEntry): bigint {
  const more = ext === 'v0' ? undefined : ext.v1;
  const sponsors = more && more.ext !== 'v0' ? more.ext.v2 : undefined;
  const { num_sponsoring, num_sponsored } = sponsors ?? { num_sponsoring: 0, num_sponsored: 0 };
  const things = 2 + num_sub_entries + num_sponsoring - num_sponsored;
  return BigInt(things) * HALF_XLM + BigInt(more?.liabilities.selling ?? 0);
}

async function readIssuer(net: Net, token: Asset) {
  const instance = new Contract(contractOf(net, token)).getFootprint();
  const { entries, latestLedger } = await net.ask((server) =>
    server.getLedgerEntries(accountKey(issuerOf(token)), instance),
  );
  let account: { entry: AccountEntry; changed: number } | undefined;
  let contract: { admin?: string } | undefined;
  for (const { val, lastModifiedLedgerSeq } of entries) {
    if (val.type === 'account') {
      const entry = val.value.toJson() as unknown as AccountEntry;
      account = { entry, changed: lastModifiedLedgerSeq ?? latestLedger };
    } else if (val.type === 'contractData' && val.value.val.type === 'scvContractInstance') {
      contract = {};
      for (const { key, val: stored } of val.value.val.value.storage ?? []) {
        if (scValToNative(key)?.[0] === 'Admin') contract.admin = scValToNative(stored);
      }
    }
  }
  return { account, contract, ledger: latestLedger };
}

/** Horizon knows the offers. It is a little behind, so this waits for the ledger `since`. */
async function readOffers(net: Net, token: Asset, since: number): Promise<Way[]> {
  const ways: Way[] = [];
  let url: string | undefined =
    `${net.network.horizon}/accounts/${token.getIssuer()}/offers?limit=${RECORDS_PER_PAGE}`;
  while (url) {
    const page: OfferPage = await getJson(url, since);
    const records = page._embedded.records;
    for (const { id, selling, buying, amount, price } of records) {
      if (selling.asset_code !== token.getCode() || selling.asset_issuer !== token.getIssuer()) {
        continue;
      }
      const wants = buying.asset_code ? `${buying.asset_code}:${buying.asset_issuer}` : 'XLM';
      ways.push({ way: 'offer', id: String(id), amount: toUnits(amount), wants, price });
    }
    url = nextOf(page);
  }
  return ways;
}

/** Everybody whom the issuer gave an allowance, from the oldest day on record to `until`. */
function recentSpenders(net: Net, token: Asset, until: number) {
  // Each server remembers other days, so one of them has to answer all of it.
  const contract = contractOf(net, token);
  return net.ask((server) => spendersOn(server, contract, issuerOf(token), until), until);
}

async function spendersOn(server: rpc.Server, contract: string, issuer: string, until: number) {
  const { oldestLedger, latestLedger: newest } = await server.getHealth();
  // The oldest ledger may be gone by the time the first request arrives.
  const since = oldestLedger + 50;
  // A server that lags behind does not need to look for all of them first.
  if (newest < until) return { spenders: [], since, latestLedger: newest };
  const starts: number[] = [];
  for (let start = since; start <= newest; start += LEDGERS_PER_REQUEST) starts.push(start);
  // Several machines can share one address. All of this is only as new as the slowest one.
  let latestLedger = newest;

  const topics = [
    [
      xdr.ScVal.scvSymbol('approve').toXdr('base64'),
      new Address(issuer).toScVal().toXdr('base64'),
      '*',
      '*',
    ],
  ];
  const filters = [{ type: 'contract' as const, contractIds: [contract], topics }];
  const found = await Promise.all(
    starts.map(async (start) => {
      const spenders: string[] = [];
      const endLedger = Math.min(start + LEDGERS_PER_REQUEST, newest + 1);
      let page = await server.getEvents({ startLedger: start, endLedger, filters, limit: 1000 });
      for (;;) {
        latestLedger = Math.min(latestLedger, page.latestLedger);
        for (const event of page.events) spenders.push(scValToNative(event.topic[2]!));
        if (page.events.length < 1000) return spenders;
        page = await server.getEvents({ cursor: page.cursor, filters, limit: 1000 });
      }
    }),
  );
  return { spenders: found.flat(), since, latestLedger };
}

/** An issuer cannot have allowed anything before it existed. */
async function isYounger(net: Net, issuer: string, since: number): Promise<boolean> {
  const page: Page<{ id: string; type: string; account?: string }> = await getJson(
    `${net.network.horizon}/accounts/${issuer}/operations?order=asc&limit=1`,
  );
  // Horizon remembers more than the 180 days that an allowance can last. If the
  // oldest thing it knows of this account is its birth, nothing came before.
  const [first] = page._embedded.records;
  const born = first?.type === 'create_account' && first.account === issuer;
  return born && Number(BigInt(first.id) >> 32n) >= since;
}

async function readAllowances(
  net: Net,
  token: Asset,
  spenders: string[],
  since: number,
): Promise<Way[]> {
  const contract = new Address(contractOf(net, token)).toScAddress();
  const from = new Address(issuerOf(token)).toScVal();
  const keys = [...new Set(spenders)].map((spender) =>
    xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract,
        key: xdr.ScVal.scvVec([
          xdr.ScVal.scvSymbol('Allowance'),
          xdr.ScVal.scvMap([
            new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('from'), val: from }),
            new xdr.ScMapEntry({
              key: xdr.ScVal.scvSymbol('spender'),
              val: new Address(spender).toScVal(),
            }),
          ]),
        ]),
        durability: xdr.ContractDataDurability.temporary,
      }),
    ),
  );
  const ways: Way[] = [];
  for (let first = 0; first < keys.length; first += 200) {
    const some = keys.slice(first, first + 200);
    const { entries, latestLedger } = await net.ask(
      (server) => server.getLedgerEntries(...some),
      since,
    );
    for (const { val } of entries) {
      if (val.type !== 'contractData') continue;
      const { spender } = scValToNative(val.value.key)[1] as { spender: string };
      const stored = scValToNative(val.value.val) as { amount: bigint; live_until_ledger: number };
      if (stored.amount > 0n && stored.live_until_ledger >= latestLedger) {
        ways.push({
          way: 'allowance',
          spender,
          amount: stored.amount,
          until: stored.live_until_ledger,
        });
      }
    }
  }
  return ways;
}

export interface Stats {
  /** How many units exist, as far as anybody counts them. */
  supply: bigint;
  /** How many accounts have opened a line for the token, also if they own none now. */
  trustlines: number;
}

/**
 * The public statistics of a token. They are a few seconds behind, so this waits
 * until they include the ledger `since`. Nothing, if nobody has ever held any.
 *
 * What a contract owns leaves these statistics when nobody touches it for months,
 * and comes back when somebody does. A token without a contract, or a young one,
 * cannot have that problem.
 */
export async function statsOf(net: Net, token: Asset, since = 0): Promise<Stats | undefined> {
  const query = `asset_code=${token.getCode()}&asset_issuer=${token.getIssuer()}`;
  const page: AssetPage = await getJson(`${net.network.horizon}/assets?${query}`, since);
  const [stats] = page._embedded.records;
  if (!stats) return undefined;
  const { accounts, balances } = stats;
  const amounts = [
    ...LINES.map((kind) => balances[kind]),
    stats.claimable_balances_amount,
    stats.liquidity_pools_amount,
    stats.contracts_amount,
  ];
  return {
    supply: amounts.reduce((sum, amount) => sum + toUnits(amount), 0n),
    trustlines: LINES.reduce((sum, kind) => sum + accounts[kind], 0),
  };
}

/** The issuer may have to say yes to an account before it can hold or trade the token. */
const LINES = ['authorized', 'authorized_to_maintain_liabilities', 'unauthorized'] as const;

export async function supplyOf(net: Net, token: Asset, since = 0): Promise<bigint> {
  return (await statsOf(net, token, since))?.supply ?? 0n;
}

/** The other tokens of the same issuer, all of them. Whoever locks one locks them all. */
export async function siblings(net: Net, token: Asset): Promise<string[]> {
  const codes: string[] = [];
  const query = `asset_issuer=${token.getIssuer()}&limit=${RECORDS_PER_PAGE}`;
  let url: string | undefined = `${net.network.horizon}/assets?${query}`;
  while (url) {
    const page: AssetPage = await getJson(url);
    codes.push(...page._embedded.records.map(({ asset_code }) => asset_code));
    url = nextOf(page);
  }
  return codes.filter((code) => code !== token.getCode());
}

/** What an account owns besides XLM, in words. After a lock nobody can move it any more. */
export async function belongings(net: Net, address: string): Promise<string[]> {
  const url = `${net.network.horizon}/accounts/${address}`;
  const { balances = [] } = await getJson<Partial<AccountRecord>>(url);
  return balances
    .filter(({ asset_type, balance }) => asset_type !== 'native' && toUnits(balance) > 0n)
    .map(
      ({ asset_code = 'shares of a pool', balance }) => `${pretty(toUnits(balance))} ${asset_code}`,
    );
}

/**
 * The accounts that own most of a token, the largest first, and what they own together. Stops
 * as soon as that is more than `most`. A claim has no room for more accounts than these.
 */
export async function largestHolders(net: Net, token: Asset, most: bigint) {
  let best: Line[] = [];
  let held = 0n;
  let url: string | undefined = holdersOf(net, token);
  while (url && held <= most) {
    const page: AccountPage = await getJson(url);
    best = [...best, ...linesOn(page, token)]
      .sort((a, b) => Number(b.units - a.units))
      .slice(0, HOLDERS_AT_ONCE);
    held = best.reduce((sum, { units }) => sum + units, 0n);
    url = nextOf(page);
  }
  return { holders: best.map(({ holder }) => holder), held };
}

/** Somebody with room for one more unit. That is where the contract has it made. */
export async function someHolder(net: Net, token: Asset): Promise<string | undefined> {
  const page: AccountPage = await getJson(holdersOf(net, token));
  return linesOn(page, token).find(({ hasRoom }) => hasRoom)?.holder;
}

const holdersOf = ({ network }: Net, token: Asset) =>
  `${network.horizon}/accounts?asset=${token.getCode()}:${token.getIssuer()}&limit=${RECORDS_PER_PAGE}`;

interface Line {
  holder: string;
  units: bigint;
  hasRoom: boolean;
}

function linesOn(page: AccountPage, token: Asset): Line[] {
  return page._embedded.records.flatMap(({ account_id, balances }) => {
    const own = balances.find(
      ({ asset_code, asset_issuer }) =>
        asset_code === token.getCode() && asset_issuer === token.getIssuer(),
    );
    if (!own) return [];
    const { balance, limit, buying_liabilities, is_authorized } = own;
    const units = toUnits(balance);
    const free = toUnits(limit ?? '0') - units - toUnits(buying_liabilities ?? '0');
    return [{ holder: account_id, units, hasRoom: free > 0n && is_authorized === true }];
  });
}

/** Horizon links to a next page even after the last one, so a page that is not full is the end. */
function nextOf<T>({ _embedded, _links }: Page<T>): string | undefined {
  return _embedded.records.length === RECORDS_PER_PAGE ? _links.next.href : undefined;
}

async function getJson<T>(url: string, since = 0): Promise<T> {
  let refusals = 0;
  const deadline = Date.now() + 60_000;
  for (;;) {
    const response = await fetch(url, { cache: 'no-store' }).catch(() => undefined);
    // Horizon does not know an account that was deleted. It has no offers then.
    if (response?.status === 404) return { _embedded: { records: [] } } as T;
    if (response?.ok) {
      if (Number(response.headers.get('latest-ledger')) >= since) return response.json();
      if (Date.now() > deadline) throw new Error('Horizon is too far behind the ledger');
      await sleep(1500);
      continue;
    }
    const { status = 503 } = response ?? {};
    const [tries, pause] = status === 429 ? [6, 5000] : status >= 500 ? [4, 1000] : [0, 0];
    if (++refusals >= tries) {
      throw new Error(response ? `Horizon said ${status}` : 'Horizon gave no answer');
    }
    await sleep(pause * refusals);
  }
}

interface Page<T> {
  _links: { next: { href: string } };
  _embedded: { records: T[] };
}
interface NamedAsset {
  asset_type: string;
  asset_code?: string;
  asset_issuer?: string;
}
type OfferPage = Page<{
  id: string;
  selling: NamedAsset;
  buying: NamedAsset;
  amount: string;
  price: string;
}>;
interface AccountRecord {
  account_id: string;
  balances: (NamedAsset & {
    balance: string;
    limit?: string;
    buying_liabilities?: string;
    is_authorized?: boolean;
  })[];
}
type AccountPage = Page<AccountRecord>;
type AssetPage = Page<{
  asset_code: string;
  accounts: Record<(typeof LINES)[number], number>;
  balances: Record<(typeof LINES)[number], string>;
  claimable_balances_amount: string;
  liquidity_pools_amount: string;
  contracts_amount: string;
}>;
