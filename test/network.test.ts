import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import { Asset, Keypair, SorobanDataBuilder, type rpc } from '@stellar/stellar-sdk';
import { sameFor } from '../src/attacks.ts';
import { Net, TESTNET, invoke, val } from '../src/network.ts';

suite('when a server refuses to answer', () => {
  const twoServers = () => new Net({ ...TESTNET, rpc: ['https://one.test', 'https://two.test'] });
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

  test('the caller hears about it if nobody answers', async () => {
    const never = () => Promise.reject(new Error('busy'));
    await assert.rejects(twoServers().ask(never), /busy/);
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
