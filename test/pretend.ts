/**
 * A network in memory with one token on it: just enough of Stellar to seal that
 * token, and to disturb the seal at any moment.
 */

import {
  Address,
  Asset,
  Keypair,
  type xdr,
  nativeToScVal,
  scValToNative,
} from '@stellar/stellar-sdk';
import {
  type AccountEntry,
  type Answer,
  type Net,
  type Party,
  TESTNET,
  val,
} from '../src/network.ts';

const DONE: Answer = { ok: true, hash: 'hash', said: 'success' };

export class Pretend {
  readonly network = TESTNET;
  readonly master = Keypair.random();
  readonly issuer = this.master.publicKey();
  readonly token = new Asset('ROOM', this.issuer);
  /** The issuer's signers with their weights, its own key among them. */
  readonly signers = new Map([[this.issuer, 1]]);
  thresholds = [0, 0, 0];
  balance = 1500_000_000n;
  supply = '1000';
  gone = false;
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
  readonly offers = new Map<string, string>();
  readonly allowances = new Map<string, bigint>();
  readonly pots: { funder: string; refund_to: string; most: bigint; xlm: bigint; ends: bigint }[] =
    [];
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
      const url = String(input);
      const ghosts = url.includes('/offers') ? this.ghosts : undefined;
      if (ghosts) this.ghosts = undefined;
      const records = this.#horizon(url, ghosts);
      const headers = { 'latest-ledger': ghosts ? '4999999' : '5000000' };
      return Response.json({ _embedded: { records } }, { headers });
    };
    try {
      return await task();
    } finally {
      globalThis.fetch = real;
    }
  }

  #horizon(url: string, offers = this.offers): unknown[] {
    const token = { asset_code: 'ROOM', asset_issuer: this.issuer };
    if (url.includes('/operations')) {
      const id = String((this.young ? 4_998_000n : 1_000_000n) << 32n);
      return [{ id, type: 'create_account', account: this.issuer }];
    }
    if (url.includes('/offers')) {
      return [...offers].map(([id, amount]) => ({
        id,
        selling: token,
        buying: { asset_type: 'native' },
        amount,
        price: '0.5000000',
      }));
    }
    if (!url.includes('/assets')) return [];
    const none = '0.0000000';
    const balances = {
      authorized: this.supply,
      authorized_to_maintain_liabilities: none,
      unauthorized: none,
    };
    const [claimable_balances_amount, liquidity_pools_amount, contracts_amount] =
      Array(3).fill(none);
    return [{ balances, claimable_balances_amount, liquidity_pools_amount, contracts_amount }];
  }

  // ---- What `Net` offers ----

  ask<T>(question: (server: never) => Promise<T>): Promise<T> {
    return question(this as never);
  }

  async account(): Promise<AccountEntry | undefined> {
    return this.gone ? undefined : this.#entry();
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

  async read(_: string, name: string, __: xdr.ScVal, number?: xdr.ScVal): Promise<unknown> {
    if (name === 'count') return this.pots.length;
    return { issuer: this.issuer, state: ['Open'], ...this.pots[scValToNative(number!)] };
  }

  // ---- What its server offers ----

  async getHealth() {
    return { oldestLedger: 4_995_000, latestLedger: 5_000_000 };
  }

  async getEvents() {
    const events = [...this.allowances.keys()].map((spender) => ({
      topic: [undefined, undefined, new Address(spender).toScVal()],
    }));
    return { events, cursor: '' };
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
      const { spender } = scValToNative(key.value.key)[1];
      const amount = this.allowances.get(spender);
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
      thresholds: bytes.map((byte) => byte.toString(16).padStart(2, '0')).join(''),
      signers: others.map(([key, weight]) => ({ key, weight })),
      num_sub_entries: others.length + this.offers.size,
      ext: 'v0',
    };
  }

  // ---- Transactions ----

  #land({ address, keys }: Party, operations: xdr.Operation[]): Answer {
    this.meanwhile();
    const weight = keys.reduce((sum, key) => sum + (this.signers.get(key.publicKey()) ?? 0), 0);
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
