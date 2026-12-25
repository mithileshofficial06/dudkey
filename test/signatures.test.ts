import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import { Keypair, Operation, TransactionBuilder } from '@stellar/stellar-sdk';
import { Signatures } from '../src/signatures.ts';
import { Pretend } from './pretend.ts';

const HIGH = Operation.setOptions({ masterWeight: 0 });
const MEDIUM = Operation.bumpSequence({ bumpTo: '0' });

/** An issuer with three signers of weight 1, two of whom have to agree on everything. */
async function board(operation = HIGH) {
  const room = new Pretend();
  const [ann, ben] = [Keypair.random(), Keypair.random()];
  room.signers.set(ann.publicKey(), 1).set(ben.publicKey(), 1);
  room.thresholds = [1, 1, 2];
  const round = new Signatures(room.transaction([operation]), (await room.net.account(''))!);
  /** What a wallet with this key gives back. */
  const sign = (...keys: Keypair[]) => {
    const copy = TransactionBuilder.fromXdr(round.toXdr(), room.network.passphrase);
    copy.sign(...keys);
    return copy.toXdr();
  };
  return { room, round, sign, ann, ben };
}

suite('signatures from wallets', () => {
  test('are counted until they weigh enough', async () => {
    const { round, sign, ann, ben } = await board();
    assert.equal(round.need, 2);
    round.take(sign(ann));
    assert.deepEqual([round.weight, round.enough], [1, false]);
    round.take(sign(ben));
    assert.deepEqual([round.weight, round.enough], [2, true]);
    assert.equal(round.transaction.signatures.length, 2);
  });

  test('that are not needed are left out, because the network refuses them', async () => {
    const { room, round, sign, ann, ben } = await board();
    round.take(sign(ann, ben, room.master));
    assert.equal(round.transaction.signatures.length, 2);
  });

  test('a lighter operation needs fewer', async () => {
    const { round, sign, ann } = await board(MEDIUM);
    round.take(sign(ann));
    assert.ok(round.enough);
  });

  test('of a stranger, or the same one twice, do not count', async () => {
    const { round, sign, ann } = await board();
    assert.throws(() => round.take(sign(Keypair.random())), /No signature on it counts/);
    round.take(sign(ann));
    assert.throws(() => round.take(sign(ann)), /No signature on it counts/);
    assert.equal(round.transaction.signatures.length, 1);
  });

  test('under something else are refused', async () => {
    const { room, round, ann } = await board();
    const other = room.transaction([Operation.setOptions({ masterWeight: 9 })]);
    other.sign(ann);
    assert.throws(() => round.take(other.toXdr()), /a different transaction/);
    assert.throws(() => round.take('hello'), /not a transaction/);
    assert.equal(round.transaction.signatures.length, 0);
  });
});
