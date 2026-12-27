/** Everything that talks to a Stellar network. Works in Node and in a browser. */

import {
  Account,
  Address,
  Asset,
  type Keypair,
  Networks,
  Operation,
  SorobanDataBuilder,
  StrKey,
  type Transaction,
  TransactionBuilder,
  authorizeEntry,
  buildWithDelegatesEntry,
  hash,
  inspectAuthEntry,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';
import testnet from '../deployments/testnet.json' with { type: 'json' };
import type { Census } from './census.ts';

export interface Network {
  name: 'testnet' | 'mainnet';
  passphrase: string;
  /** Public servers. If one refuses to answer, the next one is asked. */
  rpc: [string, ...string[]];
  horizon: string;
  explorer: string;
  friendbot?: string;
  /** Where the pot contract is. */
  pot?: string;
  /** Where the warranty is, a contract that relies on pots. */
  warranty?: string;
  /** What we found when we last read all of its ledger. */
  census?: Census;
}

export const TESTNET: Network = {
  name: 'testnet',
  passphrase: Networks.TESTNET,
  rpc: ['https://soroban-testnet.stellar.org', 'https://soroban-rpc.testnet.stellar.gateway.fm'],
  horizon: 'https://horizon-testnet.stellar.org',
  explorer: 'https://stellar.expert/explorer/testnet',
  friendbot: 'https://friendbot.stellar.org',
  pot: testnet.pot,
  warranty: testnet.warranty.contract,
};

export const MAINNET: Network = {
  name: 'mainnet',
  passphrase: Networks.PUBLIC,
  rpc: [
    'https://mainnet.sorobanrpc.com',
    'https://rpc.lightsail.network',
    'https://soroban-rpc.mainnet.stellar.gateway.fm',
    'https://stellar.api.onfinality.io/public',
  ],
  horizon: 'https://horizon.stellar.org',
  explorer: 'https://stellar.expert/explorer/public',
};

/** What the network said to one transaction. */
export interface Answer {
  ok: boolean;
  /** Set when the transaction is on the ledger. A refused one can be there too. */
  hash?: string;
  /** The network's own words, such as "tx_bad_auth" or "not enough allowance to spend". */
  said: string;
  /** What a contract call returned. */
  value?: unknown;
}

/** A contract call and what it will touch, as found in a trial run. */
export interface Prepared {
  operation: xdr.Operation;
  trial: rpc.Api.SimulateTransactionSuccessResponse;
}

/** An account and whoever signs for it. */
export interface Party {
  address: string;
  keys: Keypair[];
  /**
   * Has somebody else sign too, such as a wallet. Adds the signatures to the transaction. `again`
   * means that they have signed one already, and that somebody else was faster.
   */
  ask?: ((transaction: Transaction, again?: boolean) => Promise<void>) | undefined;
  /** Signs contract calls in its place. Since Protocol 27 accounts that are contracts allow it. */
  delegate?: Party;
}

/** An account as the network stores it, in its standard JSON form. */
export interface AccountEntry {
  account_id: string;
  seq_num: string;
  /** Units of XLM. */
  balance: string;
  /** What the account wants to decide about its own tokens. The lowest bit is about holders. */
  flags: number;
  /** Four bytes in hex. */
  thresholds: string;
  signers: { key: string; weight: number }[];
  /** Signers, trustlines, offers and data. Each ties up half an XLM. */
  num_sub_entries: number;
  ext:
    | 'v0'
    | {
        v1: {
          liabilities: { selling: string };
          ext: 'v0' | { v2: { num_sponsored: number; num_sponsoring: number } };
        };
      };
}

/** An account that signs with its own key. */
export const own = (key: Keypair): Party => ({ address: key.publicKey(), keys: [key] });

/** Highest fee offered per operation, in units of 0.0000001 XLM. */
const FEE = '100000';
const SECONDS_TO_LAND = 60;
/** People need longer than keys. They may have to find a hardware wallet, or each other. */
const SECONDS_TO_SIGN = 60 * 60;
/** Servers forget a transaction that found no room in a few ledgers. */
const SECONDS_TO_SEND_AGAIN = 25;
/** How long we look for one that the network refuses by now. It may have arrived before. */
const SECONDS_TO_SHOW_UP = 20;
/** How long nobody may answer after we have sent something, before we stop asking. */
const SECONDS_OF_SILENCE = 60;
/** How often a call may find that others were faster. Only one of them gets through per ledger. */
const OVERTAKEN = 10;
/** How long a signature inside a contract call stays valid. */
const LEDGERS_TO_SIGN = 100;
/** What fetch says when nobody answers. Each browser has its own words for it. */
const UNANSWERED = /failed to fetch|fetch failed|load failed|network ?error/i;
/** Nobody has sent this transaction. A server that is asked for it says what time it is. */
const NEVER_SENT = '0'.repeat(64);
/** Trial runs that only read need a source account, but not a real one. */
const NOBODY = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';

/**
 * The SDK sends its name with every question. Some servers turn a browser away for that, and then
 * a page would have no second server when it needs one.
 */
function serverAt(url: string): rpc.Server {
  const server = new rpc.Server(url);
  // Its client holds on to this very object, so another one in its place would change nothing.
  const headers = server.httpClient.defaults.headers as Record<string, string>;
  for (const name of Object.keys(headers)) delete headers[name];
  return server;
}

export class Net {
  readonly network: Network;
  server: rpc.Server;
  /** Milliseconds before a question is asked again. It doubles each time. */
  pause = 300;
  /** How often a question is asked before we believe that nobody answers. Takes 40 seconds. */
  patience = 8;
  /** Milliseconds of silence after which the next server gets the same question. */
  hurry = 4000;
  /** Milliseconds that the testnet's tap may take. Now and then it says nothing for minutes. */
  thirst = 20_000;
  /** How many servers have refused to answer so far. */
  #turn = 0;
  /**
   * The newest ledger that we know of: the one with our last transaction, the last that `now` has
   * seen, or the one that a transaction of ours was refused by. Several servers can share one address,
   * and not all of them are equally far. One that has not got there yet would tell us old news.
   */
  #since = 0;
  /** The last transaction of each account. An account can only have one under way. */
  readonly #lanes = new Map<string, Promise<unknown>>();

  constructor(network: Network) {
    this.network = network;
    this.server = serverAt(network.rpc[0]);
  }

  /**
   * Asks something that may be asked twice. A server that is too busy is passed over, or
   * asked again if it is the only one. So is one that has not reached the ledger `since`:
   * old news is an error in the end, never an answer.
   */
  async ask<T>(question: (server: rpc.Server) => Promise<T>, since = 0): Promise<T> {
    const oldest = Math.max(since, this.#since);
    for (let attempt = 1; ; attempt++) {
      const turn = this.#turn;
      let failure: Error;
      try {
        const answer = await this.#soonest(question);
        if (ledgerOf(answer) >= oldest) return answer;
        failure = new Error('The network lags behind. Try again in a minute');
      } catch (error) {
        // The SDK throws what the server said, and that is not always an Error.
        const { message } = error as Error;
        const said = UNANSWERED.test(message) ? 'The network gave no answer' : message;
        failure = new Error(said, { cause: error });
      }
      if (attempt >= this.patience) throw failure;
      this.#moveOn(turn);
      await sleep(this.pause * 2 ** (attempt - 1));
    }
  }

  /**
   * The first answer counts. Connections die without a word now and then, and a browser needs
   * 20 seconds to notice. Nobody has to wait for that as long as there is another server.
   */
  #soonest<T>(question: (server: rpc.Server) => Promise<T>): Promise<T> {
    const turn = this.#turn;
    const first = question(this.server);
    if (this.network.rpc.length === 1) return first;
    return new Promise((done, failed) => {
      const timer = setTimeout(() => {
        // If this one does not know either, the first one may still answer.
        question(this.#nextServer(turn)).then(
          (answer) => {
            this.#moveOn(turn);
            done(answer);
          },
          () => {},
        );
      }, this.hurry);
      first.then(done, failed).finally(() => clearTimeout(timer));
    });
  }

  /** Questions run side by side. Only the first one that has trouble changes the server. */
  #moveOn(turn: number): void {
    if (turn !== this.#turn) return;
    this.server = this.#nextServer(turn);
    this.#turn++;
  }

  #nextServer(turn: number): rpc.Server {
    const { rpc: servers } = this.network;
    return servers.length === 1 ? this.server : serverAt(servers[(turn + 1) % servers.length]!);
  }

  /** Somebody has seen this ledger. From here on, whoever has not is behind. */
  #isAt(ledger: number): void {
    this.#since = Math.max(this.#since, ledger);
  }

  /** What the network keeps about an account. Nothing, if there is none. */
  async account(address: string): Promise<AccountEntry | undefined> {
    const { entries } = await this.ask((server) => server.getLedgerEntries(accountKey(address)));
    const val = entries[0]?.val;
    return val?.type === 'account' ? (val.value.toJson() as unknown as AccountEntry) : undefined;
  }

  /** Sends classic operations in one transaction, paid by `from`. */
  send(from: Party, operations: xdr.Operation[], others: Keypair[] = []): Promise<Answer> {
    return this.#queue(from, async () => {
      const build = async () => {
        const builder = this.#from(await this.#payer(from.address), from.ask && SECONDS_TO_SIGN);
        for (const operation of operations) builder.addOperation(operation);
        return builder.build();
      };
      return this.#inTime(build, from, others);
    });
  }

  /** Calls a contract. Stops at the trial run if the network would refuse the call. */
  async call(from: Party, operation: xdr.Operation, others: Party[] = []): Promise<Answer> {
    try {
      for (let attempt = 1; ; attempt++) {
        let prepared = await this.sign(await this.prepare(from.address, operation), others);
        // Checking real signatures costs more than the first trial run knew.
        if (others.length > 0) prepared = await this.prepare(from.address, prepared.operation);
        const answer = await this.#land(attempt > 1 ? askedAgain(from) : from, prepared);
        // Somebody else changed the ledger since the trial run, so the call went
        // for something it had not announced.
        const outdated = !answer.ok && answer.said.includes('outside of the footprint');
        if (!outdated || attempt === OVERTAKEN) return answer;
      }
    } catch (error) {
      if (error instanceof Refused) return { ok: false, said: error.message };
      throw error;
    }
  }

  /**
   * Puts a call on the ledger although it may fail there. The proof of a refusal
   * is a failed transaction that anybody can look up.
   */
  async force(from: Party, prepared: Prepared): Promise<Answer> {
    return this.#land(from, roomier(prepared));
  }

  /**
   * A trial run, no older than the ledger `since`. Shows what a call touches, and throws `Refused`
   * if it cannot work.
   */
  async prepare(source: string, operation: xdr.Operation, since = 0): Promise<Prepared> {
    const transaction = this.#from(new Account(source, '0')).addOperation(operation).build();
    const trial = await this.ask((server) => server.simulateTransaction(transaction), since);
    if (rpc.Api.isSimulationError(trial)) {
      throw new Refused(refusal(trial.events) ?? trial.error.split('\n')[0]);
    }
    return { operation: withAuth(operation, trial.result?.auth ?? []), trial };
  }

  /** Reads from a contract. Costs nothing and leaves no trace. */
  read(contract: string, name: string, ...args: xdr.ScVal[]): Promise<unknown> {
    return this.readSince(0, contract, name, ...args);
  }

  /** The same, no older than the ledger `since`. */
  async readSince(since: number, contract: string, name: string, ...args: xdr.ScVal[]) {
    const { trial } = await this.prepare(NOBODY, invoke(contract, name, ...args), since);
    return trial.result ? (scValToNative(trial.result.retval) as unknown) : undefined;
  }

  /** Asks the testnet's tap for 10,000 test XLM. */
  async fund(address: string): Promise<void> {
    if (!this.network.friendbot) throw new Error(`${this.network.name} has no free XLM`);
    for (let attempt = 1; ; attempt++) {
      const url = `${this.network.friendbot}?addr=${address}`;
      const signal = AbortSignal.timeout(this.thirst);
      const response = await fetch(url, { signal }).catch(() => undefined);
      if (response?.ok) {
        const { hash } = await response.json().catch(() => ({}));
        if (hash) await this.#arrival(hash);
      }
      // Only the account counts. A kind answer can come before a transaction that fails,
      // and a transaction that worked can lose its answer.
      if (await this.account(address)) return;
      if (attempt === 4) {
        const said = response ? `said ${response.status}, but sent nothing` : 'gave no answer';
        throw new Error(`Friendbot ${said}. Try again in a minute`);
      }
      await sleep(this.pause * 2 ** (attempt + 2));
    }
  }

  /**
   * The newest ledger, and when it was closed. Pots go by this clock, not by ours. Whatever is
   * asked after this gets no older answer.
   */
  async now(): Promise<{ ledger: number; time: number }> {
    const { latestLedger: ledger, latestLedgerCloseTime } = await this.ask(async (server) => {
      // `getLatestLedger` says it too, but brings all of that ledger along, up to three megabytes.
      const answer = await server.getTransaction(NEVER_SENT);
      if (Number(answer.latestLedgerCloseTime)) return answer;
      // Our own clock in its place would make old news look new.
      throw new Error('The network does not say what time it is');
    });
    this.#isAt(ledger);
    return { ledger, time: Number(latestLedgerCloseTime) };
  }

  async ledger(): Promise<number> {
    return (await this.now()).ledger;
  }

  /** Whether a transaction is on the ledger, no matter who sent it and what became of it. */
  async landed(transaction: Transaction): Promise<boolean> {
    const { status } = await this.#fate(toHex(transaction.hash()));
    return status !== rpc.Api.GetTransactionStatus.NOT_FOUND;
  }

  /** The page for a transaction, account, token or contract in a public explorer. */
  link(kind: 'tx' | 'account' | 'asset' | 'contract' | 'liquidity-pool', id: string): string {
    return `${this.network.explorer}/${kind}/${id}`;
  }

  /** Adds the signatures of everybody but the account that pays. */
  async sign(prepared: Prepared, others: Party[], ledgers = LEDGERS_TO_SIGN): Promise<Prepared> {
    const { operation, trial } = prepared;
    if (others.length === 0) return prepared;
    const until = (await this.ledger()) + ledgers;
    const signed = (trial.result?.auth ?? []).map((entry) => {
      const { address } = inspectAuthEntry(entry);
      if (!address) return entry; // The signature under the transaction covers it.
      const signer = others.find((party) => party.address === address);
      if (!signer) throw new Refused(`nobody signed for ${address}`);
      const { delegate = signer } = signer;
      return authorizeEntry(
        delegate === signer ? entry : signedByDelegate(entry, until, delegate),
        async (_, payload) => ({ signatureScVal: signatures(delegate.keys, payload) }),
        until,
        this.network.passphrase,
        delegate.address,
      );
    });
    const auth = await Promise.all(signed);
    return {
      operation: withAuth(operation, auth),
      trial: { ...trial, result: { ...trial.result!, auth } },
    };
  }

  async #land(from: Party, { operation, trial }: Prepared): Promise<Answer> {
    return this.#queue(from, async () => {
      const build = async () => {
        const account = await this.#payer(from.address);
        const time = from.ask && SECONDS_TO_SIGN;
        const draft = this.#from(account, time).addOperation(operation).build();
        return rpc.assembleTransaction(draft, trial).build();
      };
      return this.#inTime(build, from);
    });
  }

  /**
   * Sends a transaction. If it comes too late, because the connection was gone for a minute, it
   * can never land any more. Then another one takes its place, unless people would have to sign
   * it a second time.
   */
  async #inTime(
    build: () => Promise<Transaction>,
    from: Party,
    others?: Keypair[],
  ): Promise<Answer> {
    const answer = await this.#submit(await build(), from, others);
    const again = answer.said === 'tx_too_late' && !from.ask;
    return again ? this.#submit(await build(), from, others) : answer;
  }

  async #submit(
    transaction: Transaction,
    { keys, ask }: Party,
    others: Keypair[] = [],
  ): Promise<Answer> {
    for (const key of [...keys, ...others]) transaction.sign(key);
    await ask?.(transaction);
    const hash = toHex(transaction.hash());
    // It cannot land any more once its time is over.
    const end = Number(transaction.timeBounds!.maxTime);
    let deadline = end * 1000;
    let missing = 'the transaction was dropped';
    let refused = false;
    // Some places send what they sign. Then the network refuses it here, and it worked all the same.
    let lost = ask !== undefined;
    for (;;) {
      let asked = 0;
      const sending = this.ask(async (server) => {
        // While one server is still thinking, another one can already see what it did.
        if (asked++ > 0) lost = true;
        const answer = await server
          .sendTransaction(transaction)
          .catch((error) => {
            lost = true;
            throw error;
          })
          .finally(() => asked--);
        // A server that lags behind can take it all the same. Only its refusal does not count.
        return isTaken(answer) ? { ...answer, latestLedger: undefined } : answer;
      });
      const sent = await sending.catch((error: unknown) => {
        throw lost ? new Unheard(hash, error) : error;
      });
      if (isTaken(sent)) break;
      if (sent.status === 'ERROR') {
        const said = word(sent.errorResult?.result);
        if (!lost) return { ok: false, said };
        // It may have arrived before, and only the answer got lost. If so, it is in the ledger that
        // the refusal is from, and an older one could not tell.
        missing = said;
        refused = true;
        this.#isAt(sent.latestLedger ?? 0);
        deadline = Date.now();
        break;
      }
      if (Date.now() > deadline) {
        if (!lost) return { ok: false, said: 'the network is busy' };
        missing = 'the network is busy';
        break;
      }
      await sleep(1500);
    }
    let sentAt = Date.now();
    const patient = sentAt + SECONDS_OF_SILENCE * 1000;
    for (;;) {
      const found = await this.#fate(hash).catch((error: unknown) => {
        // The line may be back in a moment, and what is on its way does not need us.
        if (Date.now() > patient) throw new Unheard(hash, error);
        return undefined;
      });
      if (found?.status === rpc.Api.GetTransactionStatus.SUCCESS) {
        const value = found.returnValue && scValToNative(found.returnValue);
        return { ok: true, hash, said: 'success', value };
      }
      if (found?.status === rpc.Api.GetTransactionStatus.FAILED) {
        return { ok: false, hash, said: whyFailed(found) };
      }
      // Only a network that answers can say that it is not there. Its clock counts, not ours: before
      // the time is over there, it can still land.
      if (found && Date.now() > deadline + 10_000) {
        const isOver = Number(found.latestLedgerCloseTime ?? Infinity) > end;
        if (refused || isOver) return { ok: false, said: missing };
        if (Date.now() > deadline + SECONDS_OF_SILENCE * 1000) {
          throw new Unheard(hash, new Error('The clocks do not agree'));
        }
      }
      if (Date.now() > sentAt + SECONDS_TO_SEND_AGAIN * 1000) {
        sentAt = Date.now();
        // Sending it twice does no harm, and what matters is what the ledger says.
        const sent = await this.server.sendTransaction(transaction).catch(() => undefined);
        // A server that lags behind may not even know the number before it.
        if (sent?.status === 'ERROR' && ledgerOf(sent) >= this.#since) {
          // Its number is used up, or its time is over. If it is not on the ledger soon, it never
          // will be. What a wallet signs would be good for an hour, and nobody waits that long.
          missing = word(sent.errorResult?.result);
          refused = true;
          this.#isAt(sent.latestLedger ?? 0);
          deadline = Math.min(deadline, sentAt + SECONDS_TO_SHOW_UP * 1000);
        }
      }
      await sleep(1000);
    }
  }

  /** What became of a transaction. From here on, only answers that include it count. */
  async #fate(hash: string): Promise<rpc.Api.GetTransactionResponse> {
    const found = await this.ask((server) => server.getTransaction(hash));
    if (found.status !== rpc.Api.GetTransactionStatus.NOT_FOUND) this.#isAt(found.ledger);
    return found;
  }

  /** Waits a while for a transaction that somebody else has sent. */
  async #arrival(hash: string): Promise<void> {
    for (let tries = 0; tries < 12; tries++) {
      const { status } = await this.#fate(hash);
      if (status !== rpc.Api.GetTransactionStatus.NOT_FOUND) return;
      await sleep(this.pause * 3);
    }
  }

  async #payer(address: string): Promise<Account> {
    const account = await this.account(address);
    if (!account) throw new Error(`There is no account ${address}`);
    return new Account(address, account.seq_num);
  }

  #from(account: Account, seconds = SECONDS_TO_LAND): TransactionBuilder {
    return new TransactionBuilder(account, {
      fee: FEE,
      networkPassphrase: this.network.passphrase,
    }).setTimeout(seconds);
  }

  #queue<T>({ address }: Party, task: () => Promise<T>): Promise<T> {
    const run = (this.#lanes.get(address) ?? Promise.resolve()).then(task, task);
    this.#lanes.set(address, run);
    return run;
  }
}

/** Somebody who signs by hand should hear why they are asked a second time. */
function askedAgain(from: Party): Party {
  const { ask } = from;
  return ask ? { ...from, ask: (transaction) => ask(transaction, true) } : from;
}

const isTaken = ({ status }: { status: string }) => status === 'PENDING' || status === 'DUPLICATE';

/** The ledger that an answer is from. Some do not say, and then it does not matter. */
const ledgerOf = (answer: unknown): number =>
  (Object(answer) as { latestLedger?: number }).latestLedger ?? Infinity;

/** Where the network stores an account. */
export function accountKey(address: string): xdr.LedgerKey {
  const key = xdr.PublicKey.publicKeyTypeEd25519(StrKey.decodeEd25519PublicKey(address));
  return xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: key }));
}

/** The network would not carry out the call. */
export class Refused extends Error {}

/**
 * Something was sent, and nobody has answered since. It may be on the ledger, or still get there.
 * So whoever hears this must not say that nothing has happened.
 */
export class Unheard extends Error {
  readonly hash: string;

  constructor(hash: string, cause: unknown) {
    super('It was sent, but the network gave no answer, so it may have gone through', { cause });
    this.hash = hash;
  }
}

export function invoke(contract: string, name: string, ...args: xdr.ScVal[]): xdr.Operation {
  return Operation.invokeContractFunction({ contract, function: name, args });
}

/** Puts a contract on the network. Ours have no owner, so it does not matter who pays. */
export async function deploy(net: Net, payer: Party, wasm: Uint8Array, ...args: xdr.ScVal[]) {
  const mustWork = (what: string, answer: Answer) => {
    if (!answer.ok) throw new Error(`${what}: ${answer.said}`);
    return answer;
  };
  const upload = mustWork('upload', await net.call(payer, Operation.uploadContractWasm({ wasm })));
  const create = Operation.createCustomContract({
    address: new Address(payer.address),
    wasmHash: hash(wasm),
    constructorArgs: args,
  });
  const created = mustWork('create', await net.call(payer, create));
  return { contract: String(created.value), upload, created };
}

/** The contract that XLM has, like every other token. */
export const xlmContract = ({ network }: Net) => Asset.native().contractId(network.passphrase);

/** Values for contract calls. */
export const val = {
  address: (address: string) => new Address(address).toScVal(),
  i128: (amount: bigint) => nativeToScVal(amount, { type: 'i128' }),
  u32: (number: number) => nativeToScVal(number, { type: 'u32' }),
  u64: (number: number | bigint) => nativeToScVal(number, { type: 'u64' }),
  /** What a contract keeps under names. They have to be in the order of the alphabet. */
  struct: (fields: Record<string, xdr.ScVal>) =>
    xdr.ScVal.scvMap(
      Object.entries(fields).map(
        ([name, val]) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(name), val }),
      ),
    ),
  /** One case of a contract enum, with what it carries. */
  variant: (name: string, ...carried: xdr.ScVal[]) =>
    xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(name), ...carried]),
};

export const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

function withAuth(operation: xdr.Operation, auth: xdr.SorobanAuthorizationEntry[]): xdr.Operation {
  if (operation.body.type !== 'invokeHostFunction') return operation;
  return Operation.invokeHostFunction({ func: operation.body.value.hostFunction, auth });
}

/** The signatures of a classic account, in the order the network wants them. */
function signatures(keys: Keypair[], payload: Uint8Array): xdr.ScVal {
  const signed = keys
    .map((key) => ({ public_key: key.rawPublicKey(), signature: key.sign(payload) }))
    .sort((a, b) => (toHex(a.public_key) < toHex(b.public_key) ? -1 : 1))
    .map((pair) =>
      nativeToScVal(pair, {
        type: { public_key: ['symbol', null], signature: ['symbol', null] },
      }),
    );
  return xdr.ScVal.scvVec(signed);
}

/** Has a place for the signature of a delegate, and none of the account itself. */
function signedByDelegate(
  entry: xdr.SorobanAuthorizationEntry,
  until: number,
  { address }: Party,
): xdr.SorobanAuthorizationEntry {
  const signature = xdr.ScVal.scvVec([]);
  const delegates = [{ address }];
  return buildWithDelegatesEntry({ entry, validUntilLedgerSeq: until, signature, delegates });
}

/** Leaves room for whatever a failing call does differently from the trial run. */
function roomier({ operation, trial }: Prepared): Prepared {
  const data = trial.transactionData.build();
  const { instructions, diskReadBytes, writeBytes } = data.resources;
  const fee = data.resourceFee * 3n;
  const transactionData = new SorobanDataBuilder(data)
    .setResources(instructions * 2, diskReadBytes + 5000, writeBytes + 5000)
    .setResourceFee(fee);
  return { operation, trial: { ...trial, transactionData, minResourceFee: String(fee) } };
}

/** Finds why a contract call failed: the first error is where it started. */
/** Why the network would not do what is on its ledger, in its own words. */
export const whyFailed = (found: rpc.Api.GetFailedTransactionResponse): string =>
  refusal(found.diagnosticEventsXdr ?? []) ?? word(found.resultXdr.result);

function refusal(events: xdr.DiagnosticEvent[]): string | undefined {
  for (const { event } of JSON.parse(JSON.stringify(events))) {
    const { topics, data } = event.body.v0;
    const [kind, error] = topics;
    if (kind?.symbol !== 'error' || !error?.error) continue;
    const [family, code] = Object.entries(error.error)[0] as [string, unknown];
    const words = data.string ?? data.vec?.find((part: { string?: string }) => part.string)?.string;
    return `${words ?? 'refused'} (${family} ${code})`;
  }
  return undefined;
}

/** The innermost word of a transaction result: {"tx_failed":["op_bad_auth"]} is "op_bad_auth". */
function word(result: unknown): string {
  const plain = JSON.parse(JSON.stringify(result ?? 'refused'));
  if (typeof plain === 'string') return plain;
  if (Array.isArray(plain)) {
    const failed = plain.find((one) => !JSON.stringify(one).includes('"success'));
    return word(failed ?? plain[0]);
  }
  const [name, inside] = Object.entries(plain)[0] ?? ['refused', undefined];
  if (name === 'tx_failed' || name === 'op_inner') return word(inside);
  return typeof inside === 'string' ? `${name} ${inside}` : name;
}
