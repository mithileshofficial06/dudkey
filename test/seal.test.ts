import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import { Keypair, StrKey, type Transaction } from '@stellar/stellar-sdk';
import { find } from '../src/find.ts';
import { type SealOptions, type Step, missingXlm, seal } from '../src/seal.ts';
import { Pretend } from './pretend.ts';

const HOME = Keypair.random().publicKey();
const REWARD = 1_000_000_000n;
const NEXT_YEAR = Math.floor(Date.now() / 1000) + 31_536_000;
const someone = () => Keypair.random().publicKey();

/** Runs the seal, up to and including the step `last`. */
async function run(room: Pretend, options: Partial<SealOptions> = {}, last?: Step['step']) {
  const steps: Step[] = [];
  const all: SealOptions = {
    keys: [room.master],
    fresh: Keypair.random(),
    refundTo: HOME,
    pot: { xlm: REWARD, ends: NEXT_YEAR },
    ...options,
  };
  await room.run(async () => {
    for await (const step of seal(room.net, room.token, all)) {
      steps.push(step);
      if (step.step === last) break;
    }
  });
  return steps;
}

const waysInto = (room: Pretend) => room.run(async () => (await find(room.net, room.token)).ways);

/** A room with the usual leftovers. */
function used(): Pretend {
  const room = new Pretend();
  room.signers.set(someone(), 1);
  room.offers.set('77', '5000');
  room.allowances.set(someone(), 10n);
  return room;
}

suite('the seal', () => {
  test('changes the lock before it cleans up', async () => {
    const room = used();
    assert.equal((await waysInto(room)).length, 3);
    const steps = await run(room);
    assert.deepEqual(room.landed, [
      ['offer 77 to 0', 'signer off', 'new signer', 'master 0'],
      ['allowance to 0'],
      ['pot of 1000000000 for 10000000000'],
      ['signer off', '489000000 XLM home'],
    ]);
    assert.deepEqual(
      steps.map(({ step }) => step),
      ['find', 'swap', 'clean', 'pot', 'lock', 'check'],
    );
    assert.deepEqual(await waysInto(room), []);
    assert.equal(room.balance, 11_000_000n); // The reserve, and what the last fee may cost.
  });

  test('an old key that strikes at the last moment gains nothing', async () => {
    const room = used();
    room.meanwhile = () => {
      if (room.landed.length > 0) return;
      room.allowances.set(someone(), 99n);
      room.offers.set('78', '9000');
    };
    await run(room);
    assert.deepEqual(await waysInto(room), []);
  });

  test('units sold meanwhile count as made', async () => {
    const room = used();
    room.meanwhile = () => {
      if (room.landed.length === 0) room.supply = '1200';
    };
    await run(room);
    assert.equal(room.pots[0]!.most, 12_000_000_000n);
  });

  test('takes away every kind of signer', async () => {
    const room = used();
    const bytes = Keypair.random().rawPublicKey();
    room.signers.set(StrKey.encodePreAuthTx(bytes), 1);
    room.signers.set(StrKey.encodeSha256Hash(bytes), 1);
    await run(room);
    assert.equal(room.signers.size, 0);
  });

  test('cancels more offers than fit into one transaction', async () => {
    const room = used();
    for (let id = 100; id < 250; id++) room.offers.set(String(id), '1');
    await run(room);
    assert.equal(room.offers.size, 0);
    assert.ok(room.landed.every((operations) => operations.length <= 100));
  });

  test('puts the token contract on the ledger if the pot needs it', async () => {
    const room = used();
    room.hasContract = false;
    await run(room);
    assert.deepEqual(room.landed[2], ['contract']);
    assert.equal(room.pots.length, 1);
  });

  test('an old token can own more than we count, so the team says how many', async () => {
    const room = used();
    room.young = false;
    await assert.rejects(run(room), /Say how many units there are/);
    assert.deepEqual(room.landed, []);
    await run(room, { pot: { xlm: REWARD, ends: NEXT_YEAR, most: 15_000_000_000n } });
    assert.equal(room.pots[0]!.most, 15_000_000_000n);
  });

  test('no contract can own an old token that has none', async () => {
    const room = used();
    room.young = room.hasContract = false;
    await run(room);
    assert.equal(room.pots[0]!.most, 10_000_000_000n);
  });

  test('a wallet signs once, and the new key does the rest', async () => {
    const room = used();
    let asked = 0;
    const ask = async (transaction: Transaction) => {
      asked++;
      transaction.sign(room.master);
    };
    await run(room, { keys: [], ask });
    assert.equal(asked, 1);
    assert.deepEqual(await waysInto(room), []);
  });

  test('a wallet that says no changes nothing', async () => {
    const room = used();
    const ask = () => Promise.reject(new Error('You said no'));
    await assert.rejects(run(room, { keys: [], ask }), /You said no/);
    assert.deepEqual(room.landed, []);
  });

  test('works without a pot', async () => {
    const room = used();
    await run(room, { pot: undefined });
    assert.equal(room.pots.length, 0);
    assert.deepEqual(await waysInto(room), []);
  });
});

suite('when a seal is interrupted', () => {
  for (const last of ['swap', 'clean', 'pot'] as const) {
    test(`after "${last}" it goes on with the new key alone`, async () => {
      const room = used();
      const fresh = Keypair.random();
      await run(room, { fresh }, last);
      await run(room, { fresh, keys: [] });
      assert.deepEqual(await waysInto(room), []);
      assert.equal(room.pots.length, 1);
    });
  }

  test('a promise that somebody broke meanwhile is not made', async () => {
    const room = used();
    const fresh = Keypair.random();
    const pot = { xlm: REWARD, ends: NEXT_YEAR, most: 10_000_000_000n };
    room.meanwhile = () => {
      if (room.landed.length === 0) room.supply = '1000.0000001';
    };
    await assert.rejects(run(room, { fresh, pot }), /1,000.0000001 already, more than the prom/);
    assert.equal(room.pots.length, 0);
    await run(room, { fresh, keys: [], pot: { ...pot, most: 10_000_000_001n } });
    assert.equal(room.pots.length, 1);
  });

  test('it goes on even if the issuer got something meanwhile', async () => {
    const room = used();
    const fresh = Keypair.random();
    await run(room, { fresh }, 'swap');
    room.owns.set('USDC', '1200.0000000');
    await run(room, { fresh, keys: [] });
    assert.deepEqual(await waysInto(room), []);
  });

  test('a refused step stops it, and the new key can try again', async () => {
    const room = used();
    const fresh = Keypair.random();
    room.refuse = 'pot';
    await assert.rejects(run(room, { fresh }), /pot: refused/);
    assert.deepEqual([...room.signers.keys()], [fresh.publicKey()]);
    room.refuse = undefined;
    await run(room, { fresh, keys: [] });
    assert.deepEqual(await waysInto(room), []);
  });
});

suite('what the seal refuses before it changes anything', () => {
  const refuses = (
    what: string,
    words: RegExp,
    change: (room: Pretend) => void,
    options: Partial<SealOptions> = {},
  ) =>
    test(what, async () => {
      const room = used();
      change(room);
      await assert.rejects(run(room, options), words);
      assert.deepEqual(room.landed, []);
    });

  refuses('a token whose contract obeys another one', /cannot seal this: its contract/, (room) => {
    room.admin = someone();
  });
  refuses('an issuer that was deleted', /cannot seal this: the issuer account/, (room) => {
    room.gone = true;
  });
  refuses('an issuer that is locked', /locked already/, (room) => room.signers.clear());
  refuses('a pot that the issuer cannot pay', /needs 0.5 more XLM/, (room) => {
    room.balance = REWARD + 20_000_000n;
  });
  test('and says to the last unit how much XLM is missing', async () => {
    const room = used();
    room.balance = 0n;
    const ways = await waysInto(room);
    room.balance = await missingXlm(room.net, room.issuer, ways, REWARD);
    assert.equal(await missingXlm(room.net, room.issuer, ways, REWARD), 0n);
    room.balance -= 1n;
    await assert.rejects(run(room), /needs 0.0000001 more XLM/);
    room.balance += 1n;
    await run(room);
    assert.deepEqual(await waysInto(room), []);
  });
  refuses('to lock in what the issuer owns', /or it is stuck for good: 1,200 USDC$/, (room) => {
    room.owns.set('USDC', '1200.0000000');
    room.owns.set('EURC', '0.0000000');
  });
  refuses('a pot whose contract is gone', /The pot contract is gone/, (room) => {
    room.wiped = true;
  });
  refuses('an empty pot', /needs some XLM/, () => {}, { pot: { xlm: 0n, ends: NEXT_YEAR } });
  refuses('a pot that is over already', /has to stay for a while/, () => {}, {
    pot: { xlm: REWARD, ends: 1_700_000_000 },
  });
  refuses('to send the rest where nobody is', /There is no account G/, (room) => {
    room.nobody = HOME;
  });
  test('to send the money back to the account that it locks', async () => {
    const room = used();
    await assert.rejects(run(room, { refundTo: room.issuer }), /locked issuer could never use/);
    assert.deepEqual(room.landed, []);
  });
  refuses('a key that does not count', /swap: tx_bad_auth/, (room) => {
    room.signers.delete(room.issuer);
  });
  refuses(
    'a promise that is false already',
    /1,000 already, more than the promised 999/,
    () => {},
    {
      pot: { xlm: REWARD, ends: NEXT_YEAR, most: 9_990_000_000n },
    },
  );
});
