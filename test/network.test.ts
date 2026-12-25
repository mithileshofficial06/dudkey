import assert from 'node:assert/strict';
import { type TestContext, suite, test } from 'node:test';
import { Asset, Keypair, Operation, SorobanDataBuilder, rpc } from '@stellar/stellar-sdk';
import { sameFor } from '../src/attacks.ts';
import { Net, type Party, TESTNET, invoke, own, val } from '../src/network.ts';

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
    assert.equal(await quick(new Net(TESTNET)).ask(later), 'here you are');
  });

  test('the caller hears about it if that goes on', async () => {
    const never = () => Promise.reject(FULL);
    await assert.rejects(twoServers().ask(never), new Error(FULL.message, { cause: FULL }));
  });

  test('a lost connection is called what it is', async () => {
    const lost = () => Promise.reject(new TypeError('fetch failed'));
    await assert.rejects(twoServers().ask(lost), /^Error: The network gave no answer$/);
  });
});

suite('when the answer to a transaction gets lost', () => {
  const { SUCCESS, NOT_FOUND } = rpc.Api.GetTransactionStatus;
  const refused = { status: 'ERROR', errorResult: { result: 'tx_bad_seq' } };

  /** Sends one, while the server gives these answers to it and to the question what became of it. */
  const send = async (
    t: TestContext,
    answers: (object | Error)[],
    fate: string,
    from: Party = own(Keypair.random()),
  ) => {
    const net = Object.assign(new Net(TESTNET), { pause: 1 });
    t.mock.method(net, 'account', async () => ({ seq_num: '7' }));
    t.mock.timers.enable({ apis: ['Date'] });
    t.mock.method(rpc.Server.prototype, 'getTransaction', async () => {
      t.mock.timers.tick(11_000);
      return { status: fate };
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

  test('one that was sent where it was signed is found', async (t) => {
    const wallet = { address: Keypair.random().publicKey(), keys: [], ask: async () => {} };
    const { ok } = await send(t, [refused], SUCCESS, wallet);
    assert.ok(ok);
  });

  test('a clear refusal is not looked up', async (t) => {
    const answer = await send(t, [refused], SUCCESS);
    assert.deepEqual(answer, { ok: false, said: 'tx_bad_seq' });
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
