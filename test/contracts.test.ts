/** What we send has to be what the contracts on testnet understand. */

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { suite, test } from 'node:test';
import { Address, Asset, Keypair, contract, type xdr } from '@stellar/stellar-sdk';
import testnet from '../deployments/testnet.json' with { type: 'json' };
import { Net, TESTNET } from '../src/network.ts';
import { type Pot, type Proof, claimPot, openPot, refundPot } from '../src/pot.ts';
import { contractOf } from '../src/token.ts';
import {
  buyUnits,
  offerUnits,
  potFor,
  settleSale,
  whyNot,
  withdrawUnits,
} from '../src/warranty.ts';

const code = (name: string) =>
  readFileSync(new URL(`../artifacts/dudkey_${name}.wasm`, import.meta.url));
const { pot, wasmHash, warranty } = testnet;
const contracts = {
  pot: { at: pot, wasmHash, code: code('pot') },
  warranty: { at: warranty.contract, wasmHash: warranty.wasmHash, code: code('warranty') },
};

/** Reads a call the way the contract does. */
async function heard(by: keyof typeof contracts, call: xdr.Operation) {
  const { body } = call;
  assert.ok(body.type === 'invokeHostFunction');
  const { hostFunction } = body.invokeHostFunctionOp;
  assert.ok(hostFunction.type === 'hostFunctionTypeInvokeContract');
  const { contractAddress, functionName, args } = hostFunction.invokeContract;
  assert.equal(Address.fromScAddress(contractAddress).toString(), contracts[by].at);

  const known = await contract.Spec.fromWasm(contracts[by].code);
  const { inputs } = known.getFunc(String(functionName));
  assert.equal(args.length, inputs.length);
  const values = inputs.map(({ name, type }, n) => [
    String(name),
    known.scValToNative(args[n]!, type),
  ]);
  return { asks: String(functionName), ...Object.fromEntries(values) };
}

const net = new Net(TESTNET);
const [issuer, somebody, other] = [1, 2, 3].map(() => Keypair.random().publicKey()) as Three;
type Three = [string, string, string];
const room = new Asset('ROOM', issuer);
const token = contractOf(net, room);

suite('the pot understands', () => {
  test('a promise', async () => {
    const terms = { funder: issuer, refundTo: somebody, most: 7n, xlm: 8n, ends: 9 };
    assert.deepEqual(await heard('pot', openPot(net, room, terms)), {
      asks: 'open',
      funder: issuer,
      refund_to: somebody,
      token,
      most: 7n,
      xlm: 8n,
      ends: 9n,
    });
  });

  const proofs: [Proof, unknown][] = [
    [
      { by: 'issuer', to: other },
      { tag: 'Issuer', values: [other] },
    ],
    [
      { by: 'allowance', spender: issuer, to: other },
      { tag: 'Allowance', values: [issuer, other] },
    ],
    [{ by: 'admin' }, { tag: 'Admin' }],
    [
      { by: 'holders', holders: [issuer, other] },
      { tag: 'Holders', values: [[issuer, other]] },
    ],
  ];
  for (const [proof, means] of proofs)
    test(`a claim by ${proof.by}`, async () => {
      const claim = { asks: 'claim', token, number: 3, finder: somebody, proof: means };
      assert.deepEqual(await heard('pot', claimPot(net, room, 3, somebody, proof)), claim);
    });

  test('a refund', async () => {
    const refund = { asks: 'refund', token, number: 3 };
    assert.deepEqual(await heard('pot', refundPot(net, room, 3)), refund);
  });
});

suite('the warranty understands', () => {
  test('an offer with its terms', async () => {
    const terms = { units: 9n, price: 8n, kept: 7n, time: 6 };
    const offer = offerUnits(net, room, { seller: somebody, pot: 1, ...terms });
    assert.deepEqual(await heard('warranty', offer), {
      asks: 'offer',
      seller: somebody,
      token,
      pot: 1,
      terms: { ...terms, time: 6n },
    });
  });

  test('somebody who buys, and whoever asks how it ended', async () => {
    const buy = { asks: 'buy', number: 4, buyer: somebody, most: 7n };
    assert.deepEqual(await heard('warranty', buyUnits(net, 4, somebody, 7n)), buy);
    assert.deepEqual(await heard('warranty', settleSale(net, 4)), { asks: 'settle', number: 4 });
    const back = { asks: 'withdraw', number: 4 };
    assert.deepEqual(await heard('warranty', withdrawUnits(net, 4)), back);
  });

  test('that people want words and not numbers', async () => {
    const reasons = (await contract.Spec.fromWasm(contracts.warranty.code)).errorCases();
    assert.equal(reasons.length, 9);
    for (const { value } of reasons) {
      const words = whyNot({ said: `failing with contract error (contract ${value})` });
      assert.doesNotMatch(words, /\d/);
    }
    // What somebody else refuses keeps its words.
    assert.equal(whyNot({ said: 'refused (contract 110)' }), 'refused (contract 110)');
    assert.equal(whyNot({ said: 'tx_bad_auth' }), 'tx_bad_auth');
  });

  test('which pot is good for a warranty', () => {
    const pot = (xlm: bigint, change: Partial<Pot> = {}): Pot => ({
      issuer,
      funder: somebody,
      refundTo: somebody,
      most: 100n,
      xlm,
      ends: 1000,
      state: 'open',
      ...change,
    });
    const closed = [pot(90n, { state: 'broken' }), pot(80n, { state: 'refunded' })];
    const weak = [pot(70n, { ends: 599 }), pot(60n, { most: 99n })];
    const pots = [...closed, ...weak, pot(5n), pot(50n, { ends: 600 }), pot(6n)];
    assert.equal(potFor(pots, 100n, 500, 100), 5);
    assert.equal(potFor(pots, 100n, 500, 101), 6);
    assert.equal(potFor([...closed, ...weak], 100n, 500, 100), undefined);
  });
});

test('the code in this folder is the code on testnet', () => {
  for (const { code, wasmHash } of Object.values(contracts))
    assert.equal(createHash('sha256').update(code).digest('hex'), wasmHash);
});
