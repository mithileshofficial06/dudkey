/**
 * A network in memory with one token on it: just enough of Stellar to seal that
 * token, and to disturb the seal at any moment.
 */

import {
  Account,
  Address,
  Asset,
  Keypair,
  type Transaction,
  TransactionBuilder,
  type xdr,
  nativeToScVal,
  scValToNative,
} from '@stellar/stellar-sdk';
import { fromUnits, toUnits } from '../src/amount.ts';
import type { Census } from '../src/census.ts';
import {
  type AccountEntry,
  type Answer,
  type Net,
  type Network,
  type Party,
  Refused,
  TESTNET,
  val,
} from '../src/network.ts';
import { DAY } from '../src/plan.ts';
import { type Report, inspect } from '../src/report.ts';

const DONE: Answer = { ok: true, hash: 'hash', said: 'success' };

/** A count of the ledger that found nothing. */
export const COUNT: Census = {
  ledger: 1,
  readAt: '2026-12-25T00:00:00Z',
  entriesRead: 0,
  tokens: [],
  pots: { holdersAtLeast: 100, tokens: 0, enough: [] },
  leaking: [],
  promised: [],
};

export class Pretend {
  readonly network: Network = { ...TESTNET };
  readonly master = Keypair.random();
  readonly issuer = this.master.publicKey();
  readonly token = new Asset('ROOM', this.issuer);
  /** The issuer's signers with their weights, its own key among them. */
  readonly signers = new Map([[this.issuer, 1]]);
  thresholds = [0, 0, 0];
  flags = 0;
  balance = 1500_000_000n;
  /** What the issuer owns of other tokens. */
  readonly owns = new Map<string, string>();
  supply = '1000';
  gone = false;
  /** An address without an account. All others have one. */
  nobody: string | undefined;
  /** Whether the issuer was made only days ago. */
  young = true;
  /** The ledger in which the issuer's account last changed. */
  touched = 4_999_000;
  /** Offers that Horizon still shows, once, although they are gone. */
  ghosts: Map<string, string> | undefined;
  admin = this.issuer;
  hasContract = true;
  /** Whether testnet was reset, and the pot contract is gone with everything else. */
  wiped = false;
  /** What the pot contract says to everybody, instead of an answer. */
  potsSay: string | undefined;
  /** What the clock of the network says. */
  time = Math.floor(Date.now() / 1000);
  /** The other tokens of the same issuer. */
  siblings: string[] = [];
  readonly offers = new Map<string, string>();
  /** XLM that others offer for the token, and that lies in its pool. */
  bids: string[] = [];
  pool: string | undefined;
  readonly allowances = new Map<string, bigint>();
  /** Whether it is so long ago that the network only remembers the allowances themselves. */
  forgetful = false;
  /** Who owns how much of the token. */
  readonly holders = new Map<string, string>();
  readonly pots: {
    funder: string;
    refund_to: string;
    most: bigint;
    xlm: bigint;
    ends: bigint;
    state?: unknown[];
  }[] = [];
  /** Pots with these numbers are put away. Only a call finds them. */
  readonly away = new Set<number>();
  /** How many questions were asked so far. */
  asked = 0;
  /** What Horizon was asked for so far. */
  readonly urls: string[] = [];
  /** Horizon has no answer to this. */
  silent: RegExp | undefined;
  /** Horizon is a hundred ledgers behind when somebody asks for this for the first time. */
  late: { asked: RegExp; before: () => void; after: () => void } | undefined;
  /** The transactions so far: what each did, in short. */
  readonly landed: string[][] = [];
  /** Runs right before transaction number `landed.length`. Others are faster sometimes. */
  meanwhile: () => void = () => {};
  /** Words for the refusal of the next transaction that does this. */
  refuse: string | undefined;

  /** This stands in for the real thing, which has private parts. */
  get net(): Net {
    return this as unknown as Net;
  }

  /** Answers for Horizon while `task` runs. */
  async run<T>(task: () => Promise<T>): Promise<T> {
    const real = globalThis.fetch;
    globalThis.fetch = async (input) => {
      const url = new URL(String(input));
      this.urls.push(url.href);
      if (this.silent?.test(url.href)) return new Response('', { status: 400 });
      const ghosts = /accounts\/\w+\/offers$/.test(url.pathname) ? this.ghosts : undefined;
      if (ghosts) this.ghosts = undefined;
      const late = this.late?.asked.test(url.href) ? this.late : undefined;
      if (late) this.late = undefined;
      const headers = { 'latest-ledger': ghosts ? '4999999' : late ? '4999900' : '5000000' };
      // Horizon answers in pages, and links to the next one even if there is none.
      late?.before();
      const all = this.#horizon(decodeURIComponent(url.href), ghosts);
      late?.after();
      const first = Number(url.searchParams.get('cursor') ?? 0);
      const records = all.slice(first, first + Number(url.searchParams.get('limit') ?? 10));
      url.searchParams.set('cursor', String(first + records.length));
      const page = { _links: { next: { href: url.href } }, _embedded: { records } };
      return Response.json({ ...page, balances: this.#balances() }, { headers });
    };
    try {
      return await task();
    } finally {
      globalThis.fetch = real;
    }
  }

  #balances(): unknown[] {
    const own = { asset_type: 'native', balance: fromUnits(this.balance) };
    const others = [...this.owns].map(([asset_code, balance]) => ({
      asset_type: 'credit_alphanum4',
      asset_code,
      balance,
    }));
    return [...others, own];
  }

  #horizon(url: string, offers = this.offers): unknown[] {
    const token = { asset_code: 'ROOM', asset_issuer: this.issuer };
    if (url.includes('/operations')) {
      const id = String((this.young ? 4_998_000n : 1_000_000n) << 32n);
      return [{ id, type: 'create_account', account: this.issuer }];
    }
    const xlm = { asset_type: 'native' };
    const name = `ROOM:${this.issuer}`;
    if (url.includes(`/offers?selling=native&buying=${name}&`)) {
      return this.bids.map((amount) => ({ selling: xlm, buying: token, amount }));
    }
    if (url.includes(`/liquidity_pools?reserves=native,${name}`)) {
      const reserves = [
        { asset: 'native', amount: this.pool },
        { asset: name, amount: '7.0000000' },
      ];
      return this.pool ? [{ reserves }] : [];
    }
    if (url.includes(`/accounts/${this.issuer}/offers`)) {
      return [...offers].map(([id, amount]) => ({
        id,
        selling: token,
        buying: xlm,
        amount,
        price: '0.5000000',
      }));
    }
    if (url.includes('/accounts?asset=')) {
      const line = { ...token, limit: '922337203685.4775807', is_authorized: true };
      return [...this.holders].map(([account_id, balance]) => ({
        account_id,
        balances: [{ ...line, balance }],
      }));
    }
    if (!url.includes('/assets')) return [];
    if (!url.includes('asset_code')) {
      return ['ROOM', ...this.siblings].map((asset_code) => ({ asset_code }));
    }
    const none = '0.0000000';
    const [claimable_balances_amount, liquidity_pools_amount, contracts_amount] =
      Array(3).fill(none);
    return [
      {
        accounts: { authorized: 3, authorized_to_maintain_liabilities: 0, unauthorized: 1 },
        balances: {
          authorized: this.supply,
          authorized_to_maintain_liabilities: none,
          unauthorized: none,
        },
        claimable_balances_amount,
        liquidity_pools_amount,
        contracts_amount,
      },
    ];
  }

  // ---- What `Net` offers ----

  ask<T>(question: (server: never) => Promise<T>, _since?: number): Promise<T> {
    this.asked++;
    return question(this as never);
  }

  async account(address: string): Promise<AccountEntry | undefined> {
    return this.gone || address === this.nobody ? undefined : this.#entry();
  }

  async now(): Promise<{ ledger: number; time: number }> {
    return { ledger: 5_000_000, time: this.time };
  }

  async ledger(): Promise<number> {
    return 5_000_000;
  }

  async send(from: Party, operations: xdr.Operation[]): Promise<Answer> {
    return this.#land(from, operations);
  }

  async call(from: Party, operation: xdr.Operation): Promise<Answer> {
    return this.#land(from, [operation]);
  }

  readSince(_since: number, ...asked: Parameters<Pretend['read']>): Promise<unknown> {
    return this.read(...asked);
  }

  async read(_: string, name: string, __: xdr.ScVal, number?: xdr.ScVal): Promise<unknown> {
    this.asked++;
    if (this.wiped) throw new Refused('trying to get non-existing value for contract instance');
    if (this.potsSay) throw new Refused(this.potsSay);
    return name === 'count' ? this.pots.length : this.#pot(scValToNative(number!));
  }

  #pot(number: number) {
    return { issuer: this.issuer, state: ['Open'], ...this.pots[number] };
  }

  // ---- What its server offers ----

  async getHealth() {
    return { oldestLedger: 4_995_000, latestLedger: 5_000_000 };
  }

  async getEvents() {
    const spenders = this.forgetful ? [] : [...this.allowances.keys()];
    const events = spenders.map((spender) => ({
      topic: [undefined, undefined, new Address(spender).toScVal()],
    }));
    return { events, cursor: '', latestLedger: 5_000_000 };
  }

  async getLedgerEntries(...keys: xdr.LedgerKey[]) {
    const entries = keys.flatMap((key) => {
      if (key.type === 'account') {
        return this.gone ? [] : { type: 'account', value: { toJson: () => this.#entry() } };
      }
      if (key.type !== 'contractData') return [];
      if (key.value.key.type === 'scvLedgerKeyContractInstance') {
        const storage = [{ key: val.variant('Admin'), val: new Address(this.admin).toScVal() }];
        const instance = { type: 'scvContractInstance', value: { storage } };
        const isToken = String(Address.fromScAddress(key.value.contract)) !== TESTNET.pot;
        const isThere = isToken ? this.hasContract : !this.wiped;
        return isThere ? { type: 'contractData', value: { val: instance } } : [];
      }
      const [kind, about, number] = scValToNative(key.value.key);
      if (kind === 'Pot') {
        if (this.away.has(number)) return [];
        const pot = nativeToScVal(this.#pot(number));
        return { type: 'contractData', value: { key: key.value.key, val: pot } };
      }
      const amount = this.allowances.get(about.spender);
      if (amount === undefined) return [];
      const stored = nativeToScVal({ amount, live_until_ledger: 5_000_001 });
      return { type: 'contractData', value: { key: key.value.key, val: stored } };
    });
    return {
      latestLedger: 5_000_000,
      entries: entries.map((entry) => ({ val: entry, lastModifiedLedgerSeq: this.touched })),
    };
  }

  #entry(): AccountEntry {
    const others = [...this.signers].filter(([key]) => key !== this.issuer);
    const bytes = [this.signers.get(this.issuer) ?? 0, ...this.thresholds];
    return {
      account_id: this.issuer,
      seq_num: '1',
      balance: String(this.balance),
      flags: this.flags,
      thresholds: bytes.map((byte) => byte.toString(16).padStart(2, '0')).join(''),
      signers: others.map(([key, weight]) => ({ key, weight })),
      num_sub_entries: others.length + this.offers.size,
      ext: 'v0',
    };
  }

  // ---- Transactions ----

  async #land({ address, keys, ask }: Party, operations: xdr.Operation[]): Promise<Answer> {
    const signed = keys.map((key) => key.publicKey());
    if (ask) {
      const transaction = this.transaction(operations);
      await ask(transaction);
      const hash = transaction.hash();
      for (const { signature } of transaction.signatures) {
        const by = (key: string) => Keypair.fromPublicKey(key).verify(hash, signature);
        signed.push([...this.signers.keys()].find(by) ?? 'a stranger');
      }
    }
    this.meanwhile();
    const weight = signed.reduce((sum, key) => sum + (this.signers.get(key) ?? 0), 0);
    if (address !== this.issuer || weight < Math.max(1, ...this.thresholds)) {
      return { ok: false, said: 'tx_bad_auth' };
    }
    const did = operations.map((operation) => {
      const { body } = operation.toJson() as { body: Record<string, any> };
      const [[name, args]] = Object.entries(body) as [[string, any]];
      return { name, args };
    });
    const words = did.map(({ name, args }) => this.#inShort(name, args));
    if (this.refuse && words.some((word) => word.startsWith(this.refuse!))) {
      return { ok: false, hash: 'hash', said: 'refused' };
    }
    for (const { name, args } of did) this.#apply(name, args);
    this.landed.push(words);
    return DONE;
  }

  /** The issuer's next transaction, before anybody signed it. */
  transaction(operations: xdr.Operation[]): Transaction {
    const { passphrase } = this.network;
    const source = new Account(this.issuer, '1');
    const builder = new TransactionBuilder(source, { fee: '100', networkPassphrase: passphrase });
    for (const operation of operations) builder.addOperation(operation);
    return builder.setTimeout(60).build();
  }

  #inShort(name: string, args: any): string {
    if (name === 'set_options') {
      const { signer, master_weight } = args;
      if (signer) return signer.weight > 0 ? 'new signer' : 'signer off';
      return `master ${master_weight}`;
    }
    if (name === 'manage_sell_offer') return `offer ${args.offer_id} to ${args.amount}`;
    if (name === 'payment') return `${args.amount} XLM home`;
    const { invoke_contract, create_contract } = args.host_function;
    if (create_contract) return 'contract';
    const [, , , fourth, fifth] = invoke_contract.args;
    if (invoke_contract.function_name === 'open') return `pot of ${fifth.i128} for ${fourth.i128}`;
    return `allowance to ${invoke_contract.args[2].i128}`;
  }

  #apply(name: string, args: any): void {
    if (name === 'set_options') {
      const { signer, master_weight, low_threshold, med_threshold, high_threshold } = args;
      if (signer?.weight === 0) this.signers.delete(signer.key);
      if (signer?.weight > 0) this.signers.set(signer.key, signer.weight);
      if (master_weight === null) return;
      if (master_weight === 0) this.signers.delete(this.issuer);
      this.thresholds = [low_threshold, med_threshold, high_threshold];
    } else if (name === 'manage_sell_offer') {
      this.offers.delete(args.offer_id);
    } else if (name === 'payment') {
      this.balance -= BigInt(args.amount);
    } else if (args.host_function.create_contract) {
      this.hasContract = true;
    } else {
      const { function_name, args: given } = args.host_function.invoke_contract;
      if (function_name === 'approve') this.allowances.delete(given[1].address);
      if (function_name !== 'open') return;
      const [funder, refund_to, , most, xlm, ends] = given;
      this.balance -= BigInt(xlm.i128);
      this.pots.push({
        funder: funder.address,
        refund_to: refund_to.address,
        most: BigInt(most.i128),
        xlm: BigInt(xlm.i128),
        ends: BigInt(ends.u64),
      });
    }
  }
}

export const SOMEBODY = 'GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H';

/** A pot, in the words of whoever writes a test. */
interface Money {
  xlm: string;
  most?: string;
  days?: number;
  state?: 'Broken' | 'Refunded';
  funder?: string;
}

/** What we find out about 1,000 ROOM with this money on it. Its issuer is locked. */
export async function about(
  pots: Money[],
  change: (room: Pretend) => void = () => {},
): Promise<Report> {
  const room = new Pretend();
  room.signers.set(room.issuer, 0);
  for (const { xlm, most = '1000', days = 90, state, funder = room.issuer } of pots) {
    const breach = { by: SOMEBODY, how: ['Issuer'], at: BigInt(room.time - DAY) };
    room.pots.push({
      funder,
      refund_to: SOMEBODY,
      most: toUnits(most),
      xlm: toUnits(xlm),
      ends: BigInt(room.time + days * DAY),
      ...(state && { state: state === 'Broken' ? ['Broken', breach] : [state] }),
    });
  }
  change(room);
  return room.run(() => inspect(room.net, room.token));
}
