/** What we send has to be what the contracts on testnet understand. */

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { suite, test } from 'node:test';
import { Address, Asset, Keypair, contract, type xdr } from '@stellar/stellar-sdk';
import testnet from '../deployments/testnet.json' with { type: 'json' };
import { buyUnits, offerUnits, settleSale } from '../src/desk.ts';
import { Net, TESTNET } from '../src/network.ts';
import { type Proof, claimPot, openPot, refundPot } from '../src/pot.ts';
import { contractOf } from '../src/token.ts';

const code = (name: string) =>
  readFileSync(new URL(`../artifacts/dudkey_${name}.wasm`, import.meta.url));
const { pot, wasmHash, desk } = testnet;
const contracts = {
  pot: { at: pot, wasmHash, code: code('pot') },
  desk: { at: desk.contract, wasmHash: desk.wasmHash, code: code('desk') },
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

suite('the desk understands', () => {
  test('an offer', async () => {
    const terms = { seller: somebody, pot: 1, units: 7n, price: 8n };
    const offer = { asks: 'offer', ...terms, token };
    assert.deepEqual(await heard('desk', offerUnits(net, room, terms)), offer);
  });

  test('somebody who buys, and somebody who asks how it ended', async () => {
    const buy = { asks: 'buy', number: 4, buyer: somebody, most: 7n };
    assert.deepEqual(await heard('desk', buyUnits(net, 4, somebody, 7n)), buy);
    assert.deepEqual(await heard('desk', settleSale(net, 4)), { asks: 'settle', number: 4 });
  });
});

test('the code in this folder is the code on testnet', () => {
  for (const { code, wasmHash } of Object.values(contracts))
    assert.equal(createHash('sha256').update(code).digest('hex'), wasmHash);
});
