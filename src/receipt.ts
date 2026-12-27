/**
 * What one transaction did, read from the network itself: which of our contracts it asked for
 * what, and who got how much from whom. That a transaction went through says none of this, and a
 * page that only claims it says no more.
 *
 * Horizon keeps the call and the amounts for as long as the network lives. What a contract has
 * answered is on the other servers for about a week. After that a receipt leaves it out.
 */

import { StrKey, rpc, scValToNative, xdr } from '@stellar/stellar-sdk';
import { fromUnits, pretty, toUnits } from './amount.ts';
import { called } from './census.ts';
import { type NamedAsset, type Page, getJson, ifKnown, pagesOf } from './horizon.ts';
import { type Net, type Network, whyFailed, xlmContract } from './network.ts';
import type { Proof } from './pot.ts';
import { dayAt, momentAt, timeInWords } from './time.ts';
import { contractOf, parseToken } from './token.ts';
import { whyNot } from './warranty.ts';

export interface Move {
  /** Decimal text. */
  amount: string;
  /** XLM, or CODE:ISSUER. */
  asset: string;
  /** Nobody, if these are new. */
  from?: string;
  /** Nobody, if these are gone. */
  to?: string;
}

export interface Receipt {
  version: 1;
  network: Network['name'];
  transaction: string;
  ledger: number;
  /** When its ledger was closed, such as 2026-12-25T17:33:24Z. */
  time: string;
  /** Whether it went through. If not, only the fee was paid. */
  ok: boolean;
  fee: { xlm: string; payer: string };
  /** What it did, in the names that the network has for that. */
  operations: string[];
  /** Who got how much from whom, as the network has booked it. The fee is not in here. */
  moves: Move[];
  /** The contract that was asked. `token` is one that the network itself has for each token. */
  contract?: { address: string; call: string; kind?: 'pot' | 'warranty' | 'token' };
  /** The token that it is about, as CODE:ISSUER. */
  token?: string;
  /** The number of the pot. */
  pot?: number;
  /** The number of the sale with a warranty. */
  sale?: number;
  /** What was shown to the pot. */
  proof?: Proof['by'];
  /** The most units that a new pot allows for, as decimal text. */
  most?: string;
  /** For how many seconds a part of the price stays back after somebody has bought. */
  wait?: number;
  /** When the money of a new pot may leave, or the warranty of a buyer ends. Unix time. */
  until?: number;
  /** Whether the promise had held when a sale was settled. If not, the buyer got the money. */
  held?: boolean;
  /** Why it did not go through. */
  why?: string;
}

/** The network does not know the transaction, or not any more. */
export class NoSuchTransaction extends Error {
  constructor(network: string) {
    super(`There is no such transaction on ${network}, or it was forgotten in a reset`);
  }
}

interface Entry {
  hash: string;
  successful: boolean;
  ledger: number;
  created_at: string;
  fee_account: string;
  fee_charged: string;
  operation_count: number;
}

interface Step extends NamedAsset {
  id: string;
  type: string;
  source_account: string;
  from?: string;
  to?: string;
  amount?: string;
  account?: string;
  funder?: string;
  starting_balance?: string;
  function?: string;
  parameters?: { type: string; value: string }[];
  asset_balance_changes?: (NamedAsset & { from?: string; to?: string; amount: string })[];
  liquidity_pool_id?: string;
  reserves_deposited?: Reserve[];
  reserves_received?: Reserve[];
}

interface Reserve {
  asset: string;
  amount: string;
}

/** One side of a trade with somebody, or one with a pool of the network, as that pool sees it. */
interface Trade {
  /** The number of its operation comes first. */
  id: string;
  type: string;
  account: string;
  seller?: string;
  sold_amount?: string;
  sold_asset_type?: string;
  sold_asset_code?: string;
  sold_asset_issuer?: string;
  bought_amount?: string;
  bought_asset_type?: string;
  bought_asset_code?: string;
  bought_asset_issuer?: string;
  liquidity_pool?: { id: string };
  sold?: { asset: string; amount: string };
  bought?: { asset: string; amount: string };
}

/** Finds the hash in whatever somebody has copied: the hash itself, or a link to it. */
export function parseHash(text: string): string {
  const found = /(?<![0-9a-f])[0-9a-f]{64}(?![0-9a-f])/i.exec(text)?.[0];
  if (!found) throw new Error('A transaction has 64 letters and digits, from 0 to 9 and a to f');
  return found.toLowerCase();
}

export async function readReceipt(net: Net, hash: string): Promise<Receipt> {
  const { horizon, name } = net.network;
  const url = `${horizon}/transactions/${hash}`;
  const all = `${url}/operations?limit=200`;
  const [entry, page, noted] = await Promise.all([
    ifKnown<Entry>(url),
    ifKnown<Page<Step>>(all),
    notesOf(net, hash),
  ]);
  if (!entry) throw new NoSuchTransaction(name);
  const { ledger, created_at, successful, fee_account, fee_charged, operation_count } = entry;
  const { records: steps } = (page ?? (await getJson<Page<Step>>(all)))._embedded;
  // What is missing here would be missing below, where it says who got what.
  if (steps.length < operation_count) {
    throw new Error('Horizon has not told us each operation of it. Try it again');
  }
  const trades: Trade[] = [];
  if (successful && steps.some(({ type }) => TRADES.test(type))) {
    for await (const page of pagesOf<Trade>(`${url}/effects?limit=200`)) trades.push(...page);
  }
  const moves = successful ? steps.flatMap((step) => movesOf(step, trades)) : [];
  const receipt: Receipt = {
    version: 1,
    network: name,
    transaction: hash,
    ledger,
    time: created_at,
    ok: successful,
    fee: { xlm: fromUnits(BigInt(fee_charged)), payer: fee_account },
    operations: steps.map(nameOfStep),
    moves,
  };
  // A new contract has parameters too, but those are for the contract itself.
  const call = steps.find((step) => /InvokeContract$/.test(step.function ?? ''))?.parameters;
  if (!call) return { ...receipt, ...noted };
  const [address, name_, ...rest] = call.map(({ value }) =>
    scValToNative(xdr.ScVal.fromXDR(value, 'base64')),
  ) as [string, string, ...unknown[]];
  const { pot, warranty } = net.network;
  const kind = address === pot ? 'pot' : address === warranty ? 'warranty' : undefined;
  if (!kind) {
    const token = await tokenWith(net, address);
    receipt.contract = { address, call: name_, ...(token && { kind: 'token' }) };
    return { ...receipt, ...(token && token !== 'native' && { token }), ...noted };
  }
  receipt.contract = { address, call: name_, kind };
  const facts = { ...factsOf(name_, rest), ...noted };
  const { token = moves.find(({ asset }) => asset !== 'XLM')?.asset, ...others } = facts;
  // Only its contract is written down in most cases. That one knows the name.
  const known = token?.startsWith('C') ? String(await net.read(token, 'name')) : token;
  return { ...receipt, ...(known && { token: known }), ...others };
}

/** Putting a contract on the network goes by the same name as calling one. */
const nameOfStep = ({ type, function: what = '' }: Step) =>
  /UploadContract/.test(what)
    ? 'upload_contract'
    : /CreateContract/.test(what)
      ? 'create_contract'
      : type;

/** The token that has this contract from the network. Anybody can write one that only says so. */
async function tokenWith(net: Net, address: string): Promise<string | undefined> {
  if (address === xlmContract(net)) return 'native';
  try {
    const token = String(await net.read(address, 'name'));
    return contractOf(net, parseToken(token)) === address ? token : undefined;
  } catch {
    return undefined;
  }
}

type Facts = Partial<
  Pick<Receipt, 'token' | 'pot' | 'sale' | 'proof' | 'most' | 'wait' | 'until' | 'held' | 'why'>
>;

/** What the question itself says. See `openPot` and the others for the order. */
function factsOf(call: string, given: unknown[]): Facts {
  const text = (at: number) => String(given[at]);
  const number = (at: number) => Number(given[at]);
  switch (call) {
    case 'open':
      return { token: text(2), most: fromUnits(given[3] as bigint), until: number(5) };
    case 'claim': {
      const [how] = given[3] as [string];
      return { token: text(0), pot: number(1), proof: how.toLowerCase() as Proof['by'] };
    }
    case 'refund':
      return { token: text(0), pot: number(1) };
    case 'offer':
      return { token: text(1), pot: number(2), wait: Number((given[3] as { time: bigint }).time) };
    case 'buy':
    case 'settle':
    case 'withdraw':
      return { sale: number(0) };
    default:
      return {};
  }
}

/** What our contracts have noted about it. Nothing, once the network has forgotten that. */
async function notesOf(net: Net, hash: string): Promise<Facts> {
  const found = await net.ask((server) => server.getTransaction(hash)).catch(() => undefined);
  if (found?.status === rpc.Api.GetTransactionStatus.FAILED) {
    return { why: whyNot({ said: whyFailed(found) }) };
  }
  if (found?.status !== rpc.Api.GetTransactionStatus.SUCCESS) return {};
  const facts: Facts = {};
  const { pot, warranty } = net.network;
  const ours = [pot, warranty].map((address) => address && hexOf(address));
  for (const { body, contractId } of found.events.contractEventsXdr.flat()) {
    // Other contracts can use the same words.
    if (body.type !== 'v0' || !ours.includes(String(contractId))) continue;
    const [event, token, number] = body.v0.topics.map((topic) => scValToNative(topic));
    const said = scValToNative(body.v0.data) as Record<string, unknown>;
    if (event === 'opened') Object.assign(facts, { token, pot: number });
    if (event === 'offered') Object.assign(facts, { token, sale: number });
    if (event === 'bought') Object.assign(facts, { token, until: Number(said.until) });
    if (event === 'settled') Object.assign(facts, { token, held: said.held });
    if (event === 'withdrawn') Object.assign(facts, { token });
  }
  return facts;
}

const hexOf = (contract: string) =>
  [...StrKey.decodeContract(contract)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

const TRADES = /^path_payment|_offer$/;

const nameOf = ({ asset_type, asset_code, asset_issuer }: NamedAsset) =>
  asset_type === 'native' ? 'XLM' : `${asset_code}:${asset_issuer}`;

/** What may move something without saying here how much of it. */
const SILENT = /claimable_balance|account_merge|inflation/;

/** Whether more may have moved than the receipt has. Contracts of others can have tokens inside. */
export const mayLackMoves = ({ ok, operations, contract }: Receipt): boolean =>
  ok &&
  (operations.some((name) => SILENT.test(name)) || (contract !== undefined && !contract.kind));

function movesOf(step: Step, trades: Trade[]): Move[] {
  if (step.type === 'create_account') {
    const { starting_balance: amount, funder: from, account: to } = step;
    return [{ amount: tidy(amount!), asset: 'XLM', from: from!, to: to! }];
  }
  if (step.type === 'clawback') {
    return [
      { amount: tidy(step.amount!), asset: nameOf(step), from: step.from!, to: step.asset_issuer! },
    ];
  }
  const {
    source_account: who,
    liquidity_pool_id: pool,
    reserves_deposited,
    reserves_received,
  } = step;
  if (pool && reserves_deposited) {
    return reserves_deposited.map((part) => ({ ...plain(part), from: who, to: pool }));
  }
  if (pool && reserves_received) {
    return reserves_received.map((part) => ({ ...plain(part), from: pool, to: who }));
  }
  // Horizon lists a trade between two accounts twice, once for each of them.
  const own = trades.filter(
    ({ id, account }) =>
      BigInt(id.split('-')[0]!) === BigInt(step.id) && account === step.source_account,
  );
  const traded = TRADES.test(step.type) ? own.flatMap(sidesOf) : [];
  // Whoever trades may do it for somebody else.
  if (step.type === 'payment' || (step.to && step.from !== step.to)) {
    const { amount, from, to } = step;
    return [...traded, { amount: tidy(amount!), asset: nameOf(step), from: from!, to: to! }];
  }
  if (TRADES.test(step.type)) return traded;
  return (step.asset_balance_changes ?? []).map((change) => ({
    amount: tidy(change.amount),
    asset: nameOf(change),
    ...(change.from && { from: change.from }),
    ...(change.to && { to: change.to }),
  }));
}

/** What went one way, and what came back for it. */
function sidesOf(trade: Trade): Move[] {
  const { account, seller, liquidity_pool: pool, sold, bought } = trade;
  if (trade.type === 'trade') {
    const side = (what: 'sold' | 'bought') => ({
      amount: tidy(trade[`${what}_amount`]!),
      asset: nameOf({
        asset_type: trade[`${what}_asset_type`]!,
        asset_code: trade[`${what}_asset_code`]!,
        asset_issuer: trade[`${what}_asset_issuer`]!,
      }),
    });
    return [
      { ...side('sold'), from: account, to: seller! },
      { ...side('bought'), from: seller!, to: account },
    ];
  }
  if (trade.type === 'liquidity_pool_trade') {
    return [
      { ...plain(bought!), from: account, to: pool!.id },
      { ...plain(sold!), from: pool!.id, to: account },
    ];
  }
  return [];
}

/** Pools have their own way to say what is in them. */
const plain = ({ asset, amount }: Reserve) => ({
  amount: tidy(amount),
  asset: asset === 'native' ? 'XLM' : asset,
});

/** 40.0000000 is 40. */
const tidy = (amount: string) => fromUnits(toUnits(amount));

// ---- The same in words ----

const SHOWN: Record<Proof['by'], string> = {
  issuer: 'They still had a key of the issuer, and made 0.0000001 more in front of the contract.',
  allowance:
    'An old allowance still worked. With it they made 0.0000001 more in front of the contract.',
  admin: 'They showed that the contract of the token obeys somebody other than its issuer.',
  holders: 'They showed holders who own more than was promised.',
};

/** What the network means when it says no. Its own words are for those who write contracts. */
const MEANS: [said: RegExp, means: string][] = [
  [/^signer does not belong/, 'a key that signed it does not count for that account'],
  [/^no account signatures/, 'nobody had signed for the account whose word it takes'],
  [/^not enough allowance/, 'there was no allowance for that, or none that was left'],
  [/too_few_offers$/, 'nobody had any of it for sale'],
  [/already_exist$/, 'that account was there already'],
  [/has_sub_entries$/, 'that account still held something, so nobody could close it'],
];

/** A headline, and what it means. */
export function inWords(receipt: Receipt): { title: string; words: string } {
  const { ok, contract, moves, token, held, wait, until, most } = receipt;
  const code = token ? called(token) : 'the token';
  const total = (asset: 'XLM' | 'units') =>
    moves
      .filter((move) => (move.asset === 'XLM') === (asset === 'XLM'))
      .reduce((sum, { amount }) => sum + toUnits(amount), 0n);
  const xlm = `${pretty(total('XLM'))} XLM`;
  const units = `${pretty(total('units'))} ${code}`;
  if (!ok) {
    const who = contract ? 'The contract said no' : 'The network said no';
    const { why = '' } = receipt;
    const means = MEANS.find(([said]) => said.test(why))?.[1];
    const reason = means ?? `${why.slice(0, 1).toLowerCase()}${why.slice(1)}`;
    const own = means ? ` In the words of the network: ${why}.` : '';
    return {
      title: 'Refused.',
      words: `${who}${reason && `: ${reason}`}. Nothing moved, except the fee.${own}`,
    };
  }
  switch (contract?.kind && contract.call) {
    case 'open':
      return {
        title: `${xlm} went into a pot.`,
        words: `They say that there will never be more than ${pretty(toUnits(most!))} ${code}. Whoever has a proof that this is false can take them. If nobody has, they can go back after ${dayAt(until!)}.`,
      };
    case 'claim':
      return {
        title: `${xlm} for a proof.`,
        words: `Somebody showed that the promise about ${code} was false. ${SHOWN[receipt.proof!]} So the pot paid them.`,
      };
    case 'refund':
      return {
        title: `${xlm} went back.`,
        words: `They had been in a pot of ${code}, and nobody had won them before the time was over.`,
      };
    case 'offer':
      return {
        title: `${units} are for sale.`,
        words: `They wait at the contract. A part of the price stays there for ${timeInWords(wait!)} after somebody has bought them.`,
      };
    case 'withdraw':
      return {
        title: `${units} went back.`,
        words: 'Nobody had bought them, and the seller took them back.',
      };
    case 'buy': {
      const [paid, kept] = [total('XLM'), stays(receipt)];
      const now = kept < paid ? `The seller got ${pretty(paid - kept)} at once. ` : '';
      const time = until === undefined ? 'for a while' : `until ${momentAt(until)}`;
      return {
        title: `${units} for ${xlm}.`,
        words: `The buyer has the ${code}. ${now}${pretty(kept)} XLM stay with the contract ${time}. They go back to the buyer if somebody takes the pot with a proof before then, and to the seller if nobody does.`,
      };
    }
    case 'settle':
      return settled(xlm, code, held);
    default:
      return other(receipt);
  }
}

/** Whoever gets units from their issuer gets new ones. */
const isNew = ({ asset, from }: Move) =>
  asset !== 'XLM' && (from === undefined || asset.endsWith(`:${from}`));

/** How many units more there were afterwards. */
export const newUnits = ({ moves }: Pick<Receipt, 'moves'>): bigint =>
  moves.filter(isNew).reduce((sum, { amount }) => sum + toUnits(amount), 0n);

/** What accounts do without a contract of ours, such as the lock itself. */
const DOES: Record<string, string> = {
  set_options: 'changed who can sign for an account',
  payment: 'paid somebody',
  create_account: 'opened an account',
  account_merge: 'closed an account',
  change_trust: 'got an account ready for a token',
  clawback: 'took some of a token away from somebody',
  create_claimable_balance: 'left something for somebody to pick up',
  claim_claimable_balance: 'picked something up',
  liquidity_pool_deposit: 'put something into a trading pool',
  liquidity_pool_withdraw: 'took something out of a trading pool',
  manage_sell_offer: 'changed an offer',
  manage_buy_offer: 'changed an offer',
  create_passive_sell_offer: 'made an offer',
  path_payment_strict_send: 'traded on the market of the network',
  path_payment_strict_receive: 'traded on the market of the network',
  set_trust_line_flags: 'changed what somebody may do with a token',
  manage_data: 'wrote a note into an account',
  upload_contract: 'left the code of a contract on the network',
  create_contract: 'put a contract on the network',
  extend_footprint_ttl: 'paid for the network to keep something for longer',
  restore_footprint: 'brought back what the network had put away',
};

/** What the contract does that the network has for a token. */
const ASKED: Record<string, string> = {
  approve: 'lets somebody else spend what one has',
  burn: 'takes some off the ledger',
  clawback: 'takes some away from somebody',
  mint: 'makes new ones',
  set_admin: 'changes whom this contract obeys',
  set_authorized: 'changes whether somebody may use the token',
  transfer: 'pays somebody',
  transfer_from: 'pays with what somebody else has left to one',
};

function other(receipt: Receipt): { title: string; words: string } {
  const { operations, moves, contract, token } = receipt;
  const { asset } = moves.find(isNew) ?? {};
  const title = asset
    ? `${pretty(newUnits({ moves: moves.filter((move) => move.asset === asset) }))} new ${called(asset)}.`
    : contract && !contract.kind
      ? 'A call of a contract that is not ours.'
      : operations.includes('create_contract')
        ? 'A new contract.'
        : operations.includes('upload_contract')
          ? 'Code for a contract.'
          : 'None of our contracts took part.';
  if (contract) {
    const { call, kind } = contract;
    const whose = kind ? `the contract of ${token ? called(token) : 'XLM'}` : 'it';
    const means = kind && ASKED[call] ? `, which ${ASKED[call]}` : '';
    return { title, words: `This transaction called "${call}" of ${whose}${means}.` };
  }
  const done = new Set(operations.map((name) => DOES[name]));
  const [last = 'did something that we have no words for', ...rest] = [...done]
    .filter((words) => words !== undefined)
    .reverse();
  const all = rest.length > 0 ? `${rest.reverse().join(', ')} and ${last}` : last;
  return { title, words: `This transaction ${all}.` };
}

function settled(xlm: string, code: string, held?: boolean): { title: string; words: string } {
  if (held === undefined) {
    return {
      title: `${xlm} were paid out.`,
      words:
        'They had stayed back after a sale with a warranty. Whether the buyer or the seller got them is a detail that the network keeps for about a week, so we cannot say it any more.',
    };
  }
  return held
    ? {
        title: `${xlm} went to the seller.`,
        words: `They had stayed back when somebody bought ${code}. When the time was over, nobody had taken the pot with a proof. That does not say that no more can ever be made.`,
      }
    : {
        title: `${xlm} went back to the buyer.`,
        words: `They had stayed back when somebody bought ${code}. Somebody took the pot with a proof before the time was over, so the promise had not held. The buyer keeps the ${code} as well.`,
      };
}

/** What stayed with the contract when somebody bought. */
function stays({ moves, contract }: Receipt): bigint {
  const kept = moves.find(({ asset, to }) => asset === 'XLM' && to === contract?.address);
  return toUnits(kept?.amount ?? '0');
}

/** The network keeps pools of its own that trade with everybody. They have a number instead of an address. */
export const isPool = (address: string) => /^[0-9a-f]{64}$/.test(address);

/** Who somebody is in this transaction, if it says so. */
export function roleOf(receipt: Receipt, address: string): string | undefined {
  if (isPool(address)) return 'a trading pool';
  const { contract, fee, moves, token, held } = receipt;
  if (address === contract?.address && contract.kind) return `the ${contract.kind} contract`;
  if (address === token?.split(':')[1]) return 'the issuer';
  const xlm = moves.filter(({ asset }) => asset === 'XLM');
  const units = moves.filter(({ asset }) => asset !== 'XLM');
  const gives = (some: Move[]) => some.some(({ from }) => from === address);
  const gets = (some: Move[]) => some.some(({ to }) => to === address);
  // Whoever takes part only by sending it, or by holding the piece that a proof makes.
  const others =
    address === fee.payer ? 'the sender' : gets(units) ? 'an account that can hold it' : undefined;
  switch (contract?.kind && contract.call) {
    case 'open':
      return gives(xlm) ? 'who bet it' : others;
    case 'claim':
      return gets(xlm) ? 'the finder' : others;
    case 'offer':
      return gives(units) ? 'the seller' : others;
    case 'withdraw':
      return gets(units) ? 'the seller' : others;
    case 'buy':
      return gives(xlm) ? 'the buyer' : gets(xlm) ? 'the seller' : others;
    case 'settle':
      if (held === undefined || !gets(xlm)) return others;
      return held ? 'the seller' : 'the buyer';
    default:
      return address === fee.payer ? 'the sender' : undefined;
  }
}
