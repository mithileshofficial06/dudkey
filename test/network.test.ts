import assert from 'node:assert/strict';
import { type TestContext, suite, test } from 'node:test';
import {
  Asset,
  Keypair,
  Operation,
  SorobanDataBuilder,
  type Transaction,
  buildAuthorizationEntryPreimage,
  hash,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';
import { sameFor } from '../src/attacks.ts';
import { Net, type Party, TESTNET, Unheard, invoke, own, sleep, val } from '../src/network.ts';

/** What the testnet's server says when everybody asks at once. */
const FULL = { code: -32004, message: 'preflight queue full; retry later' };

suite('when a server refuses to answer', () => {
  const quick = (net: Net) => Object.assign(net, { pause: 1 });
  const twoServers = () =>
    quick(new Net({ ...TESTNET, rpc: ['https://one.test', 'https://two.test'] }));
  const host = ({ serverURL }: rpc.Server) => new URL(String(serverURL)).host;
  const question = async (server: rpc.Server) => {
    if (host(server) === 'one.test') throw new Error('busy');
    return host(server);
  };

  test('the next one is asked, and stays', async () => {
    const net = twoServers();
    assert.equal(await net.ask(question), 'two.test');
    assert.equal(host(net.server), 'two.test');
  });

  test('questions side by side move on together', async () => {
    const net = twoServers();
    const answers = await Promise.all([net.ask(question), net.ask(question), net.ask(question)]);
    assert.deepEqual(answers, ['two.test', 'two.test', 'two.test']);
  });

  test('the only one is asked again', async () => {
    let asked = 0;
    const later = async () => (++asked < 4 ? Promise.reject(FULL) : 'here you are');
    const alone = quick(new Net({ ...TESTNET, rpc: ['https://one.test'] }));
    assert.equal(await alone.ask(later), 'here you are');
  });

  test('the caller hears about it if that goes on', async () => {
    const never = () => Promise.reject(FULL);
    await assert.rejects(twoServers().ask(never), new Error(FULL.message, { cause: FULL }));
  });

  // A server that does not know a header turns browsers away, and only browsers. No other test
  // would have noticed that the page had no second server.
  test('a question carries no name of the SDK', async () => {
    const real = globalThis.fetch;
    const sent: string[][] = [];
    globalThis.fetch = async (input, init) => {
      sent.push([...new Request(input, init).headers.keys()]);
      return Response.json({ jsonrpc: '2.0', id: 1, result: { status: 'healthy' } });
    };
    try {
      const net = twoServers();
      await net.ask((server) => server.getHealth());
      await net.ask(async (server) => {
        if (host(server) === 'one.test') throw new Error('busy');
        return server.getHealth();
      });
    } finally {
      globalThis.fetch = real;
    }
    assert.deepEqual(sent, [['content-type'], ['content-type']]);
  });

  test('a lost connection is called what it is', async () => {
    const lost = () => Promise.reject(new TypeError('fetch failed'));
    await assert.rejects(twoServers().ask(lost), /^Error: The network gave no answer$/);
  });
});

suite('when a server says nothing at all', () => {
  const twoServers = () => {
    const net = new Net({ ...TESTNET, rpc: ['https://one.test', 'https://two.test'] });
    return Object.assign(net, { pause: 1, hurry: 5 });
  };
  const isFirst = ({ serverURL }: rpc.Server) => String(serverURL).includes('one');
  const never = new Promise<never>(() => {});

  test('the next one gets the same question, and stays', async () => {
    const net = twoServers();
    const question = async (server: rpc.Server) => (isFirst(server) ? never : 'here you are');
    assert.equal(await net.ask(question), 'here you are');
    assert.ok(!isFirst(net.server));
  });

  test('nobody else is asked as long as it answers in time', async () => {
    const net = Object.assign(twoServers(), { hurry: 60_000 });
    let asked = 0;
    assert.equal(await net.ask(async () => ++asked), 1);
    assert.ok(isFirst(net.server));
  });

  test('it may still answer when the next one has no answer', async () => {
    const net = twoServers();
    const slow = async (server: rpc.Server) => {
      if (!isFirst(server)) throw new Error('busy');
      await sleep(40);
      return 'here you are';
    };
    assert.equal(await net.ask(slow), 'here you are');
    assert.ok(isFirst(net.server));
  });

  test('a transaction that it took without a word is not refused', async (t) => {
    const net = twoServers();
    t.mock.method(net, 'account', async () => ({ seq_num: '7' }));
    // The first server passed it on, and the second one sees that its number is used up.
    t.mock.method(rpc.Server.prototype, 'sendTransaction', function (this: rpc.Server) {
      const refusal = { status: 'ERROR', errorResult: { result: 'tx_bad_seq' }, latestLedger: 100 };
      return isFirst(this) ? never : Promise.resolve(refusal);
    });
    const { SUCCESS } = rpc.Api.GetTransactionStatus;
    const fate = { status: SUCCESS, ledger: 100 };
    t.mock.method(rpc.Server.prototype, 'getTransaction', async () => fate);
    const operation = Operation.bumpSequence({ bumpTo: '0' });
    assert.ok((await net.send(own(Keypair.random()), [operation])).ok);
  });
});

suite('when one of the servers lags behind', () => {
  const { SUCCESS } = rpc.Api.GetTransactionStatus;
  /** Answers from these ledgers, one after the other. The last one goes on for ever. */
  const from = (ledgers: number[]) => async () => {
    const latestLedger = ledgers.length > 1 ? ledgers.shift()! : ledgers[0]!;
    return { latestLedger };
  };
  /** Somebody whose transactions all land in ledger 100. */
  const sender = (t: TestContext) => {
    const net = Object.assign(new Net(TESTNET), { pause: 1 });
    t.mock.method(net, 'account', async () => ({ seq_num: '7' }));
    const sent = { status: 'PENDING', latestLedger: 100 };
    t.mock.method(rpc.Server.prototype, 'sendTransaction', async () => sent);
    t.mock.method(rpc.Server.prototype, 'getTransaction', async () => ({
      status: SUCCESS,
      ledger: 100,
    }));
    const send = () => net.send(own(Keypair.random()), [Operation.bumpSequence({ bumpTo: '0' })]);
    return { net, send };
  };

  test('any answer will do before our first transaction', async (t) => {
    const { net } = sender(t);
    assert.deepEqual(await net.ask(from([98, 100])), { latestLedger: 98 });
  });

  test('it is asked again until it knows our last one', async (t) => {
    const { net, send } = sender(t);
    assert.ok((await send()).ok);
    assert.deepEqual(await net.ask(from([98, 99, 100, 101])), { latestLedger: 100 });
    assert.equal(await net.ask(async () => 'no ledger in it'), 'no ledger in it');
  });

  test('its refusal does not count', async (t) => {
    const { send } = sender(t);
    assert.ok((await send()).ok);
    // It would take a transaction with the number of the last one, and no other.
    const refusal = { status: 'ERROR', errorResult: { result: 'tx_bad_seq' }, latestLedger: 99 };
    const answers = [refusal, refusal, { status: 'PENDING', latestLedger: 100 }];
    t.mock.method(rpc.Server.prototype, 'sendTransaction', async () => answers.shift());
    assert.ok((await send()).ok);
    assert.equal(answers.length, 0);
  });

  test('nor does it later, while a transaction is on its way', async (t) => {
    const { net, send } = sender(t);
    assert.ok((await send()).ok);
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
    const { NOT_FOUND } = rpc.Api.GetTransactionStatus;
    const refusal = { status: 'ERROR', errorResult: { result: 'tx_bad_seq' }, latestLedger: 99 };
    const answers = [{ status: 'PENDING' }, refusal, { status: 'PENDING' }];
    t.mock.method(rpc.Server.prototype, 'sendTransaction', async () => answers.shift());
    // It lands after a minute and a half. What a wallet signs is good for an hour.
    const fates = [NOT_FOUND, NOT_FOUND, NOT_FOUND, NOT_FOUND, SUCCESS];
    t.mock.method(rpc.Server.prototype, 'getTransaction', async () => {
      t.mock.timers.tick(20_000);
      return { status: fates.shift(), ledger: 101 };
    });
    const wallet = { address: Keypair.random().publicKey(), keys: [], ask: async () => {} };
    assert.ok((await net.send(wallet, [Operation.bumpSequence({ bumpTo: '0' })])).ok);
    assert.equal(answers.length, 0);
  });

  test('what it takes is on its way, and is not sent again', async (t) => {
    const { send } = sender(t);
    assert.ok((await send()).ok);
    // By the second time it could have arrived. Then the network says tx_bad_seq.
    const late = async () => ({ status: 'PENDING', latestLedger: 99 });
    const sent = t.mock.method(rpc.Server.prototype, 'sendTransaction', late);
    assert.ok((await send()).ok);
    assert.equal(sent.mock.callCount(), 1);
  });

  test('nobody waits for ever, but old news is never an answer', async (t) => {
    const { net, send } = sender(t);
    await send();
    await assert.rejects(net.ask(from([99])), /^Error: The network lags behind/);
  });

  test('the number of the newest ledger can be old news too', async (t) => {
    const { net, send } = sender(t);
    await send();
    const ledgers = [98, 99, 101];
    t.mock.method(rpc.Server.prototype, 'getTransaction', async () => ({
      latestLedger: ledgers.shift(),
      latestLedgerCloseTime: '1798207599',
    }));
    assert.deepEqual(await net.now(), { ledger: 101, time: 1798207599 });
  });

  test('nothing that is asked after the clock is older than it', async (t) => {
    const { net } = sender(t);
    t.mock.method(rpc.Server.prototype, 'getTransaction', async () => ({
      latestLedger: 100,
      latestLedgerCloseTime: '1798207599',
    }));
    assert.deepEqual(await net.ask(from([98])), { latestLedger: 98 });
    await net.now();
    assert.deepEqual(await net.ask(from([98, 99, 100])), { latestLedger: 100 });
  });

  test('one that hides the time is passed over, and our own clock does not stand in', async (t) => {
    const { net } = sender(t);
    const times = [undefined, '', '0', '1798207599'];
    t.mock.method(rpc.Server.prototype, 'getTransaction', async () => ({
      latestLedger: 100,
      latestLedgerCloseTime: times.shift(),
    }));
    assert.deepEqual(await net.now(), { ledger: 100, time: 1798207599 });
    t.mock.method(rpc.Server.prototype, 'getTransaction', async () => ({ latestLedger: 100 }));
    await assert.rejects(net.now(), /does not say what time it is/);
  });

  test('whoever has seen a ledger can ask for news that is not older', async (t) => {
    const { net } = sender(t);
    assert.deepEqual(await net.ask(from([98, 99, 100]), 99), { latestLedger: 99 });
    await assert.rejects(net.ask(from([98]), 99), /lags behind/);
  });
});

suite('a new account', () => {
  const { SUCCESS, FAILED, NOT_FOUND } = rpc.Api.GetTransactionStatus;
  type Fate = { status: string; ledger?: number };
  /** Friendbot sends one transaction after the other, and these are their fates. */
  const tap = (t: TestContext, fates: Fate[], status = 200) => {
    const net = Object.assign(new Net(TESTNET), { pause: 1 });
    let there = false;
    const asked = t.mock.method(rpc.Server.prototype, 'getTransaction', async () => {
      const fate = fates.length > 1 ? fates.shift()! : fates[0]!;
      there ||= fate.status === SUCCESS;
      return fate;
    });
    t.mock.method(net, 'account', async () => (there ? { seq_num: '7' } : undefined));
    const url = t.mock.method(globalThis, 'fetch', async () =>
      Response.json({ hash: 'ab' }, { status }),
    );
    return { net, asked: asked.mock, sent: url.mock };
  };
  const somebody = Keypair.random().publicKey();

  test('has to be known by the server before we go on', async (t) => {
    const { net, asked } = tap(t, [{ status: NOT_FOUND }, { status: SUCCESS, ledger: 100 }]);
    await net.fund(somebody);
    assert.deepEqual(asked.calls[0]!.arguments, ['ab']);
    const ledgers = [99, 100];
    const answer = await net.ask(async () => ({ latestLedger: ledgers.shift()! }));
    assert.deepEqual(answer, { latestLedger: 100 });
  });

  test('is asked for again if the first transaction failed', async (t) => {
    const fates = [
      { status: FAILED, ledger: 99 },
      { status: SUCCESS, ledger: 100 },
    ];
    const { net, sent } = tap(t, fates);
    await net.fund(somebody);
    assert.equal(sent.callCount(), 2);
  });

  test('is asked for again if the tap does not say a word', async (t) => {
    const { net, sent } = tap(t, [{ status: SUCCESS, ledger: 100 }]);
    net.thirst = 20;
    // The time limit alone does not keep a test running.
    const awake = setInterval(() => {}, 5);
    t.after(() => clearInterval(awake));
    const silence = (_: unknown, { signal }: RequestInit) =>
      new Promise((_, fail) => signal!.addEventListener('abort', () => fail(signal!.reason)));
    sent.mockImplementationOnce(silence as () => Promise<Response>);
    await net.fund(somebody);
    assert.equal(sent.callCount(), 2);
  });

  test('is not taken for granted if it never arrives', async (t) => {
    const { net, sent } = tap(t, [{ status: NOT_FOUND }]);
    await assert.rejects(net.fund(somebody), /^Error: Friendbot said 200, but sent nothing/);
    assert.equal(sent.callCount(), 4);
  });

  test('that exists already needs nothing', async (t) => {
    const { net, sent } = tap(t, [{ status: SUCCESS, ledger: 100 }], 400);
    t.mock.method(net, 'account', async () => ({ seq_num: '7' }));
    await net.fund(somebody);
    assert.equal(sent.callCount(), 1);
  });
});

suite('when the answer to a transaction gets lost', () => {
  const { SUCCESS, NOT_FOUND } = rpc.Api.GetTransactionStatus;
  const refused = { status: 'ERROR', errorResult: { result: 'tx_bad_seq' } };

  /** Sends one, while the server gives these answers to it and to the question what became of it. */
  const send = async (
    t: TestContext,
    answers: (object | Error)[],
    fate: string | (() => string | object),
    from: Party = own(Keypair.random()),
  ) => {
    const net = Object.assign(new Net(TESTNET), { pause: 1 });
    t.mock.method(net, 'account', async () => ({ seq_num: '7' }));
    t.mock.timers.enable({ apis: ['Date'] });
    t.mock.method(rpc.Server.prototype, 'getTransaction', async () => {
      t.mock.timers.tick(11_000);
      const found = typeof fate === 'string' ? fate : fate();
      return { ledger: 1, ...(typeof found === 'string' ? { status: found } : found) };
    });
    t.mock.method(rpc.Server.prototype, 'sendTransaction', async () => {
      const answer = answers.shift();
      if (answer instanceof Error) throw answer;
      return answer;
    });
    return net.send(from, [Operation.bumpSequence({ bumpTo: '0' })]);
  };

  test('it is sent again, and one that had arrived is found', async (t) => {
    const { ok, hash } = await send(t, [new TypeError('fetch failed'), refused], SUCCESS);
    assert.ok(ok);
    assert.match(hash!, /^[0-9a-f]{64}$/);
  });

  test('one that never arrived counts as refused', async (t) => {
    const answer = await send(t, [new TypeError('fetch failed'), refused], NOT_FOUND);
    assert.deepEqual(answer, { ok: false, said: 'tx_bad_seq' });
  });

  test('a ledger from before the refusal cannot say that it never arrived', async (t) => {
    const wallet = { address: Keypair.random().publicKey(), keys: [], ask: async () => {} };
    // It has used up its number itself, in ledger 101.
    const refusal = { ...refused, latestLedger: 101 };
    const fates = [
      { status: NOT_FOUND, latestLedger: 100 },
      { status: SUCCESS, latestLedger: 101 },
    ];
    assert.ok((await send(t, [refusal], () => fates.shift()!, wallet)).ok);
    t.mock.reset();
    const never = () => ({ status: NOT_FOUND, latestLedger: 101 });
    const answer = await send(t, [refusal], never, wallet);
    assert.deepEqual(answer, { ok: false, said: 'tx_bad_seq' });
  });

  test('it was not dropped before its time is over on the network', async (t) => {
    /** Nobody finds it. Ours says a minute more each time, and the clock of the network this. */
    const never = (latestLedgerCloseTime: string) => () => {
      t.mock.timers.tick(60_000);
      return { status: NOT_FOUND, latestLedgerCloseTime };
    };
    const taken = () => [{ status: 'PENDING' }, { status: 'PENDING' }, { status: 'PENDING' }];
    // It is good for 60 seconds, and the clock begins at zero here.
    await assert.rejects(send(t, taken(), never('59')), Unheard);
    t.mock.reset();
    assert.deepEqual(await send(t, taken(), never('61')), {
      ok: false,
      said: 'the transaction was dropped',
    });
  });

  test('nobody hears that nothing has happened if nobody can know', async (t) => {
    const lost = () => new TypeError('fetch failed');
    // It never got an answer. One of the tries may have arrived.
    const silent = send(t, Array.from({ length: 20 }, lost), SUCCESS);
    await assert.rejects(silent, (error) => {
      assert.ok(error instanceof Unheard);
      assert.match(error.message, /may have gone through/);
      return /^[0-9a-f]{64}$/.test(error.hash);
    });
    t.mock.reset();
    // It was taken, and then the line went dead for good.
    const cut = () => {
      throw lost();
    };
    await assert.rejects(send(t, [{ status: 'PENDING' }], cut), Unheard);
    t.mock.reset();
    // Nothing was sent, so there is nothing to look for.
    const net = Object.assign(new Net(TESTNET), { pause: 1 });
    t.mock.method(rpc.Server.prototype, 'getLedgerEntries', cut);
    const never = net.send(own(Keypair.random()), [Operation.bumpSequence({ bumpTo: '0' })]);
    await assert.rejects(never, (error) => !(error instanceof Unheard));
  });

  test('a line that comes back within a minute is no trouble', async (t) => {
    let looks = 0;
    const fate = () => {
      if (looks++ < 4) throw new TypeError('fetch failed');
      return SUCCESS;
    };
    // Each look takes eleven seconds here, and one question asks up to eight times.
    assert.ok((await send(t, [{ status: 'PENDING' }], fate)).ok);
  });

  test('one that was sent where it was signed is found', async (t) => {
    const wallet = { address: Keypair.random().publicKey(), keys: [], ask: async () => {} };
    const { ok } = await send(t, [refused], SUCCESS, wallet);
    assert.ok(ok);
  });

  test('one that can never land is given up, although a wallet signs for an hour', async (t) => {
    const wallet = { address: Keypair.random().publicKey(), keys: [], ask: async () => {} };
    // It is looked for every eleven seconds here. In an hour that would be 330 times.
    let looks = 0;
    const lands = (after: number) => () => (looks++ < after ? NOT_FOUND : SUCCESS);
    const answers = () => [{ status: 'PENDING' }, refused];
    const answer = await send(t, answers(), lands(Infinity), wallet);
    assert.deepEqual(answer, { ok: false, said: 'tx_bad_seq' });
    assert.ok(looks < 9, `looked for it ${looks} times`);
    t.mock.reset();
    // If it was the first one that had landed, the second one is refused as well, and all is well.
    looks = 0;
    assert.ok((await send(t, answers(), lands(4), wallet)).ok);
  });

  test('a clear refusal is not looked up', async (t) => {
    const answer = await send(t, [refused], SUCCESS);
    assert.deepEqual(answer, { ok: false, said: 'tx_bad_seq' });
  });

  test('one that came too late is made again, once', async (t) => {
    const late = { status: 'ERROR', errorResult: { result: 'tx_too_late' } };
    const taken = { status: 'PENDING' };
    assert.ok((await send(t, [late, taken], SUCCESS)).ok);
    t.mock.reset();
    assert.deepEqual(await send(t, [late, late, taken], SUCCESS), {
      ok: false,
      said: 'tx_too_late',
    });
  });

  test('but nobody has to sign twice', async (t) => {
    const late = { status: 'ERROR', errorResult: { result: 'tx_too_late' } };
    const ask = t.mock.fn(async () => {});
    const wallet = { address: Keypair.random().publicKey(), keys: [], ask };
    const answer = await send(t, [late], NOT_FOUND, wallet);
    assert.deepEqual(answer, { ok: false, said: 'tx_too_late' });
    assert.equal(ask.mock.callCount(), 1);
  });
});

suite('when others change the ledger first', () => {
  const { SUCCESS, FAILED } = rpc.Api.GetTransactionStatus;
  const said = 'trying to access contract data key outside of the footprint';
  const error = [{ symbol: 'error' }, { error: { storage: 'exceeded_limit' } }];
  const overtaken = {
    status: FAILED,
    ledger: 1,
    diagnosticEventsXdr: [{ event: { body: { v0: { topics: error, data: { string: said } } } } }],
  };

  /** Calls a contract while somebody else is faster that many times. */
  const call = async (t: TestContext, times: number, from: Party = own(Keypair.random())) => {
    const net = new Net(TESTNET);
    const operation = invoke(Asset.native().contractId(TESTNET.passphrase), 'decimals');
    const transactionData = new SorobanDataBuilder();
    const trial = { _parsed: true, transactionData, minResourceFee: '1', result: { auth: [] } };
    t.mock.method(net, 'account', async () => ({ seq_num: '7' }));
    t.mock.method(net, 'prepare', async () => ({ operation, trial }));
    t.mock.method(rpc.Server.prototype, 'sendTransaction', async () => ({ status: 'PENDING' }));
    const asked = t.mock.method(rpc.Server.prototype, 'getTransaction', async () =>
      times-- > 0 ? overtaken : { status: SUCCESS, ledger: 1 },
    );
    const answer = await net.call(from, operation);
    return { ...answer, tries: asked.mock.callCount() };
  };

  test('a call looks at the ledger again and goes on', async (t) => {
    const { ok, tries } = await call(t, 7);
    assert.ok(ok);
    assert.equal(tries, 8);
  });

  test('and says so to whoever has to sign once more', async (t) => {
    const ask = t.mock.fn(async (_: Transaction, _again?: boolean) => {});
    const wallet = { address: Keypair.random().publicKey(), keys: [], ask };
    const { ok } = await call(t, 1, wallet);
    assert.ok(ok);
    assert.deepEqual(
      ask.mock.calls.map(({ arguments: [, again = false] }) => again),
      [false, true],
    );
  });

  test('but not for ever', async (t) => {
    const { ok, tries } = await call(t, Infinity);
    assert.ok(!ok);
    assert.equal(tries, 10);
  });
});

suite('inside a contract call', () => {
  const [account, delegate] = [Keypair.random(), Keypair.random()] as [Keypair, Keypair];
  const address = account.publicKey();
  const call = {
    contract_address: Asset.native().contractId(TESTNET.passphrase),
    function_name: 'transfer',
    args: [],
  };
  /** The entry that `address` has to sign, after `by` has signed it. */
  const signed = async (t: TestContext, by: Party) => {
    const net = new Net(TESTNET);
    t.mock.method(net, 'ledger', async () => 1000);
    const entry = xdr.SorobanAuthorizationEntry.fromJson({
      credentials: {
        address: { address, nonce: '7', signature_expiration_ledger: 0, signature: 'void' },
      },
      root_invocation: { function: { contract_fn: call }, sub_invocations: [] },
    });
    const trial = { result: { auth: [entry] } } as rpc.Api.SimulateTransactionSuccessResponse;
    const operation = invoke(call.contract_address, 'transfer');
    return (await net.sign({ operation, trial }, [by])).trial.result!.auth[0]!;
  };
  /** Whether this is the one signature of `key` for all that the entry says. */
  const counts = (entry: xdr.SorobanAuthorizationEntry, signature: xdr.ScVal, key: Keypair) => {
    const [one, ...more] = scValToNative(signature) as { signature: Uint8Array }[];
    const until = 1000 + 100;
    const preimage = buildAuthorizationEntryPreimage(entry, until, TESTNET.passphrase);
    return more.length === 0 && key.verify(hash(preimage.toXdr()), one!.signature);
  };

  test('an account signs for itself', async (t) => {
    const entry = await signed(t, own(account));
    assert.ok(entry.credentials.type === 'sorobanCredentialsAddress');
    assert.ok(counts(entry, entry.credentials.address.signature, account));
  });

  test('or somebody else signs in its place', async (t) => {
    const entry = await signed(t, { address, keys: [], delegate: own(delegate) });
    assert.ok(entry.credentials.type === 'sorobanCredentialsAddressWithDelegates');
    const { addressCredentials, delegates } = entry.credentials.addressWithDelegates;
    assert.deepEqual(scValToNative(addressCredentials.signature), []);
    assert.ok(counts(entry, delegates[0]!.signature, delegate));
  });

  test('or nobody does', async (t) => {
    await assert.rejects(signed(t, own(delegate)), new RegExp(`nobody signed for ${address}`));
  });
});

test('a call for one token becomes the same call for another', () => {
  const [one, other, holder] = [1, 2, 3].map(() => Keypair.random().publicKey());
  const pay = (from: string) => {
    const xlm = Asset.native().contractId(TESTNET.passphrase);
    return invoke(xlm, 'transfer', val.address(from), val.address(holder!), val.i128(1n));
  };
  const trial = {
    transactionData: new SorobanDataBuilder(),
  } as rpc.Api.SimulateTransactionSuccessResponse;
  const moved = sameFor({ operation: pay(one!), trial }, [[one!, other!]]);
  assert.deepEqual(moved.operation.toJson(), pay(other!).toJson());
});
