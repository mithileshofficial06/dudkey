/** Everything that talks to a Stellar network. Works in Node and in a browser. */

import {
  Account,
  Address,
  type Keypair,
  Networks,
  Operation,
  SorobanDataBuilder,
  type Transaction,
  TransactionBuilder,
  authorizeEntry,
  inspectAuthEntry,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';

export interface Network {
  name: 'testnet' | 'mainnet';
  passphrase: string;
  rpc: string;
  horizon: string;
  explorer: string;
  friendbot?: string;
}

export const TESTNET: Network = {
  name: 'testnet',
  passphrase: Networks.TESTNET,
  rpc: 'https://soroban-testnet.stellar.org',
  horizon: 'https://horizon-testnet.stellar.org',
  explorer: 'https://stellar.expert/explorer/testnet',
  friendbot: 'https://friendbot.stellar.org',
};

export const MAINNET: Network = {
  name: 'mainnet',
  passphrase: Networks.PUBLIC,
  rpc: 'https://mainnet.sorobanrpc.com',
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

/** The keys that sign for each account in a contract call, by account address. */
export type Signers = Record<string, Keypair[]>;

/** Highest fee offered per operation, in units of 0.0000001 XLM. */
const FEE = '100000';
const SECONDS_TO_LAND = 60;
/** How long a signature inside a contract call stays valid. */
const LEDGERS_TO_SIGN = 100;
/** Trial runs that only read need a source account, but not a real one. */
const NOBODY = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';

export class Net {
  readonly network: Network;
  readonly server: rpc.Server;
  /** The last transaction of each account. An account can only have one under way. */
  readonly #lanes = new Map<string, Promise<unknown>>();

  constructor(network: Network) {
    this.network = network;
    this.server = new rpc.Server(network.rpc);
  }

  /** Sends classic operations in one transaction. */
  send(source: Keypair, operations: xdr.Operation[], signers: Keypair[] = [source]): Promise<Answer> {
    return this.#queue(source, async () => {
      const builder = this.#from(await this.server.getAccount(source.publicKey()));
      for (const operation of operations) builder.addOperation(operation);
      return this.#submit(builder.build(), signers);
    });
  }

  /** Calls a contract. Stops at the trial run if the network would refuse the call. */
  async call(source: Keypair, operation: xdr.Operation, signers: Signers = {}): Promise<Answer> {
    let prepared: Prepared;
    try {
      prepared = await this.#sign(await this.prepare(source.publicKey(), operation), signers);
      if (Object.keys(signers).length > 0) {
        // Checking real signatures costs more than the first trial run knew.
        prepared = await this.prepare(source.publicKey(), prepared.operation);
      }
    } catch (error) {
      if (error instanceof Refused) return { ok: false, said: error.message };
      throw error;
    }
    return this.#land(source, prepared);
  }

  /**
   * Puts a call on the ledger although it may fail there. The proof of a refusal
   * is a failed transaction that anybody can look up.
   */
  async force(source: Keypair, prepared: Prepared, signers: Signers = {}): Promise<Answer> {
    return this.#land(source, roomier(await this.#sign(prepared, signers)));
  }

  /** A trial run. Shows what a call touches, and throws `Refused` if it cannot work. */
  async prepare(source: string, operation: xdr.Operation): Promise<Prepared> {
    const transaction = this.#from(new Account(source, '0')).addOperation(operation).build();
    const trial = await this.server.simulateTransaction(transaction);
    if (rpc.Api.isSimulationError(trial)) {
      throw new Refused(refusal(trial.events) ?? trial.error.split('\n')[0]);
    }
    return { operation: withAuth(operation, trial.result?.auth ?? []), trial };
  }

  /** Reads from a contract. Costs nothing and leaves no trace. */
  async read(contract: string, name: string, ...args: xdr.ScVal[]): Promise<unknown> {
    const { trial } = await this.prepare(NOBODY, invoke(contract, name, ...args));
    return trial.result ? scValToNative(trial.result.retval) : undefined;
  }

  /** Asks the testnet's tap for 10,000 test XLM. */
  async fund(address: string): Promise<void> {
    if (!this.network.friendbot) throw new Error(`${this.network.name} has no free XLM`);
    for (let attempt = 1; ; attempt++) {
      const response = await fetch(`${this.network.friendbot}?addr=${address}`);
      if (response.ok) return;
      if (attempt === 4) throw new Error(`Friendbot said ${response.status}. Try again in a minute.`);
      await sleep(2000 * attempt);
    }
  }

  async ledger(): Promise<number> {
    return (await this.server.getLatestLedger()).sequence;
  }

  /** The page for a transaction, account, token or contract in a public explorer. */
  link(kind: 'tx' | 'account' | 'asset' | 'contract', id: string): string {
    return `${this.network.explorer}/${kind}/${id}`;
  }

  async #land(source: Keypair, { operation, trial }: Prepared): Promise<Answer> {
    return this.#queue(source, async () => {
      const account = await this.server.getAccount(source.publicKey());
      const draft = this.#from(account).addOperation(operation).build();
      return this.#submit(rpc.assembleTransaction(draft, trial).build(), [source]);
    });
  }

  async #sign({ operation, trial }: Prepared, signers: Signers): Promise<Prepared> {
    const until = (await this.ledger()) + LEDGERS_TO_SIGN;
    const signed = (trial.result?.auth ?? []).map((entry) => {
      const { address } = inspectAuthEntry(entry);
      if (!address) return entry; // The signature under the transaction covers it.
      const keys = signers[address];
      if (!keys) throw new Refused(`nobody signed for ${address}`);
      return authorizeEntry(
        entry,
        async (_, payload) => ({ signatureScVal: signatures(keys, payload) }),
        until,
        this.network.passphrase,
      );
    });
    return { operation: withAuth(operation, await Promise.all(signed)), trial };
  }

  async #submit(transaction: Transaction, signers: Keypair[]): Promise<Answer> {
    for (const signer of signers) transaction.sign(signer);
    const deadline = Date.now() + SECONDS_TO_LAND * 1000;
    for (;;) {
      const sent = await this.server.sendTransaction(transaction);
      if (sent.status === 'PENDING' || sent.status === 'DUPLICATE') break;
      if (sent.status === 'ERROR') return { ok: false, said: word(sent.errorResult?.result) };
      if (Date.now() > deadline) return { ok: false, said: 'the network is busy' };
      await sleep(1500);
    }
    const hash = toHex(transaction.hash());
    for (;;) {
      const found = await this.server.getTransaction(hash);
      if (found.status === rpc.Api.GetTransactionStatus.SUCCESS) {
        const value = found.returnValue && scValToNative(found.returnValue);
        return { ok: true, hash, said: 'success', value };
      }
      if (found.status === rpc.Api.GetTransactionStatus.FAILED) {
        const said = refusal(found.diagnosticEventsXdr ?? []) ?? word(found.resultXdr.result);
        return { ok: false, hash, said };
      }
      // It cannot land any more once its time is over.
      if (Date.now() > deadline + 10_000) return { ok: false, said: 'the transaction was dropped' };
      await sleep(1000);
    }
  }

  #from(account: Account): TransactionBuilder {
    return new TransactionBuilder(account, {
      fee: FEE,
      networkPassphrase: this.network.passphrase,
    }).setTimeout(SECONDS_TO_LAND);
  }

  #queue<T>(source: Keypair, task: () => Promise<T>): Promise<T> {
    const lane = source.publicKey();
    const run = (this.#lanes.get(lane) ?? Promise.resolve()).then(task, task);
    this.#lanes.set(lane, run);
    return run;
  }
}

/** The network would not carry out the call. */
export class Refused extends Error {}

export function invoke(contract: string, name: string, ...args: xdr.ScVal[]): xdr.Operation {
  return Operation.invokeContractFunction({ contract, function: name, args });
}

/** Values for contract calls. */
export const val = {
  address: (address: string) => new Address(address).toScVal(),
  i128: (amount: bigint) => nativeToScVal(amount, { type: 'i128' }),
  u32: (number: number) => nativeToScVal(number, { type: 'u32' }),
  u64: (number: number | bigint) => nativeToScVal(number, { type: 'u64' }),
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
