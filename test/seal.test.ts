import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import { Keypair, StrKey, type Transaction } from '@stellar/stellar-sdk';
import { find } from '../src/find.ts';
import { endOf, optionsOf } from '../src/plan.ts';
import { type SealOptions, type Step, missingXlm, seal } from '../src/seal.ts';
import { Pretend } from './pretend.ts';

const HOME = Keypair.random().publicKey();
const REWARD = 1_000_000_000n;
const NEXT_YEAR = Math.floor(Date.now() / 1000) + 31_536_000;
const someone = () => Keypair.random().publicKey();

/** Runs the seal, up to and including the step `last`. */
async function run(
  room: Pretend,
  options: Partial<SealOptions> = {},
  last?: Step['step'],
  steps: Step[] = [],
) {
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

  suite('when an old key lets somebody in right before the lock changes', () => {
    const thief = someone();
    type Strike = (room: Pretend) => void;
    const letIn: Strike = ({ signers }) => signers.set(thief, 1);
    /** The thief is faster than us: the first strike lands right before our first transaction. */
    const struck = (...strikes: Strike[]) => {
      const room = used();
      room.meanwhile = () => strikes[room.landed.length]?.(room);
      return room;
    };

    test('they are out again before any money moves', async () => {
      const room = struck(letIn);
      const steps = await run(room);
      assert.deepEqual(room.landed, [
        ['offer 77 to 0', 'signer off', 'new signer', 'master 0'],
        ['signer off', 'master 0'],
        ['allowance to 0'],
        ['pot of 1000000000 for 10000000000'],
        ['signer off', '489000000 XLM home'],
      ]);
      assert.deepEqual(await waysInto(room), []);
      const { closed, answers } = steps.find((step) => step.step === 'clean')!;
      assert.equal(closed.length, answers.length);
      const [first] = closed;
      assert.deepEqual(first?.way === 'sign' && first.signers.map(({ key }) => key), [thief]);
    });

    test('what they did until then is cleared out too', async () => {
      const room = struck(letIn, ({ signers, allowances, offers }) => {
        allowances.set(someone(), 99n);
        offers.set('78', '9000');
        signers.set(someone(), 1);
      });
      await run(room);
      assert.deepEqual(await waysInto(room), []);
      assert.equal(room.pots.length, 1);
    });

    test('the old master key goes off again if they turn it on', async () => {
      const room = struck(letIn, ({ signers, issuer }) => signers.set(issuer, 1));
      await run(room);
      assert.deepEqual(await waysInto(room), []);
    });

    test('after an interruption the new key alone throws them out', async () => {
      const room = struck(letIn);
      const fresh = Keypair.random();
      await run(room, { fresh }, 'swap');
      assert.equal(room.signers.size, 2);
      await run(room, { fresh, keys: [] });
      assert.deepEqual(await waysInto(room), []);
      assert.equal(room.pots.length, 1);
    });

    /** Whatever the thief can still do, nobody pays for it and the last key stays on. */
    const givesUp = (what: string, words: RegExp, strikes: Strike[], options = {}) =>
      test(`it stops before any money moves if ${what}`, async () => {
        const room = struck(...strikes);
        await assert.rejects(run(room, options), words);
        assert.equal(room.pots.length, 0);
        assert.ok(!room.landed.flat().some((did) => did.endsWith('home')));
      });
    const another: Strike = ({ signers }) => signers.set(someone(), 1);
    const takeOver: Strike = ({ signers }) => {
      signers.clear();
      signers.set(thief, 1);
    };
    const obeyThem: Strike = (room) => (room.admin = thief);
    givesUp('they keep coming back', /keeps adding keys/, Array(50).fill(another));
    givesUp('they are faster with the next one', /tx_bad_auth/, [letIn, takeOver]);
    givesUp('the contract obeys them', /cannot seal this: the account/, [obeyThem]);
    givesUp('it does and there is no pot', /cannot seal this: the account/, [obeyThem], {
      pot: undefined,
    });

    const makeOneMore: Strike = (room) => (room.supply = '1000.0000001');
    const makeMore: Strike = (room) => (room.supply = '7000');
    givesUp('they make more than the offer and the allowance could', /made more/, [makeMore]);
    givesUp('they do it with a key of their own', /made more/, [letIn, makeMore]);

    test('what the offer and the allowance could make is no reason to stop', async () => {
      const room = struck(makeOneMore);
      await run(room);
      assert.deepEqual(
        room.pots.map(({ most }) => most),
        [10_000_000_001n],
      );
    });

    test('whoever knows how many there are can go on after that', async () => {
      const room = struck(makeMore);
      const fresh = Keypair.random();
      await assert.rejects(run(room, { fresh }), /made more/);
      const pot = { xlm: REWARD, ends: NEXT_YEAR, most: 70_000_000_000n };
      await run(room, { fresh, keys: [], pot });
      assert.deepEqual(await waysInto(room), []);
      assert.equal(room.pots.length, 1);
    });

    test('it stops before any money moves if they turn the new key off', async () => {
      const room = used();
      const pot = { xlm: REWARD, ends: NEXT_YEAR };
      const options = { keys: [room.master], fresh: Keypair.random(), refundTo: HOME, pot };
      const all = async () => {
        for await (const { step } of seal(room.net, room.token, options)) {
          if (step === 'swap') takeOver(room);
        }
      };
      await assert.rejects(room.run(all), /new key does not count any more/);
      assert.equal(room.landed.length, 1);
    });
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

  // The first transaction takes 70 of them, and each one after it a hundred.
  for (const count of [70, 71, 170, 171, 950]) {
    test(`cancels ${count} offers, and the old keys still sign once`, async () => {
      const room = new Pretend();
      room.balance = 2n ** 62n;
      for (let id = 0; id < count; id++) room.offers.set(String(id), '1');
      let asked = 0;
      const ask = async (transaction: Transaction) => {
        asked++;
        transaction.sign(room.master);
      };
      const steps = await run(room, { keys: [], ask });
      assert.equal(asked, 1);
      assert.equal(room.offers.size, 0);
      assert.ok(room.landed.every((operations) => operations.length <= 100));
      // The new lock is in the first transaction, whatever else is.
      assert.deepEqual(room.landed[0]!.slice(-2), ['new signer', 'master 0']);
      const closed = steps.flatMap((step) => ('closed' in step ? step.closed : []));
      assert.equal(closed.length, count);
    });
  }

  test('takes back an old allowance that nobody could find, if somebody names it', async () => {
    const [partner, other] = [someone(), someone()];
    const room = used();
    room.allowances.clear();
    room.allowances.set(partner, 70n);
    room.forgetful = true;
    assert.equal((await waysInto(room)).length, 2);
    await run(room, { spenders: [other, partner] });
    assert.equal(room.allowances.size, 0);
  });

  test('says at the end whether it could look everywhere', async () => {
    const room = used();
    const last = async (one: Pretend) => {
      const step = (await run(one, { pot: undefined })).at(-1)!;
      return step.step === 'check' && step.findings.complete;
    };
    assert.equal(await last(room), true);
    const old = used();
    old.young = false;
    assert.equal(await last(old), false);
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

suite('what a seal says at the end', () => {
  test('is no success as long as there is a way in', async () => {
    const room = used();
    room.meanwhile = () => {
      // An allowance that nobody knew of shows up when the last key is off.
      if (room.landed.length === 3) room.allowances.set(someone(), 99n);
    };
    const steps: Step[] = [];
    await assert.rejects(
      run(room, {}, undefined, steps),
      /^Error: The issuer is locked, but more can still be made: G/,
    );
    assert.equal(steps.at(-1)!.step, 'lock');
  });

  test('does not sound like a failed lock if only the last look fails', async () => {
    const room = used();
    room.meanwhile = () => {
      if (room.landed.length === 3) room.silent = /offers/;
    };
    await assert.rejects(run(room), /^Error: The issuer is locked. Only the last look did not/);
    assert.equal(room.signers.size, 0);
  });
});

suite('when a seal is interrupted', () => {
  /** What the first run and the second one ask for. Says how many pots there are in the end. */
  const again = async (first: object, second: object, before?: (room: Pretend) => void) => {
    const room = used();
    const fresh = Keypair.random();
    const pot = { xlm: REWARD, ends: NEXT_YEAR };
    room.balance += 3n * REWARD;
    await run(room, { fresh, pot: { ...pot, ...first } }, 'pot');
    before?.(room);
    await run(room, { fresh, keys: [], pot: { ...pot, ...second } });
    assert.deepEqual(await waysInto(room), []);
    return room.pots.length;
  };

  test('a pot that says less than what is asked for now stops it', async () => {
    const soon = { ends: Math.floor(Date.now() / 1000) + 86_400 };
    const less: [object, object][] = [
      [soon, {}],
      [{ xlm: REWARD - 1n }, {}],
      [{ most: 11_000_000_000n }, { most: 10_000_000_000n }],
      [{}, { refundTo: someone() }],
    ];
    for (const [first, { refundTo, ...second }] of less as [object, Partial<SealOptions>][]) {
      const room = used();
      const fresh = Keypair.random();
      const pot = { xlm: REWARD, ends: NEXT_YEAR };
      await run(room, { fresh, pot: { ...pot, ...first } }, 'pot');
      room.balance += 2n * REWARD;
      const asks = { fresh, keys: [], pot: { ...pot, ...second }, ...(refundTo && { refundTo }) };
      await assert.rejects(run(room, asks), /There is a pot already, and it says something else/);
      // The key that can still change things is on, and no money was spent twice.
      assert.deepEqual([...room.signers.keys()], [fresh.publicKey()]);
      assert.equal(room.pots.length, 1);
      await run(room, { ...asks, pot: undefined });
      assert.deepEqual(await waysInto(room), []);
    }
  });

  test('a pot that says at least as much is enough', async () => {
    assert.equal(await again({}, {}), 1);
    assert.equal(await again({ xlm: 2n * REWARD }, { ends: NEXT_YEAR - 1 }), 1);
    assert.equal(await again({ most: 11_000_000_000n }, {}), 1);
  });

  test('money that went back, was taken or is over does not count', async () => {
    const changes: ((room: Pretend) => void)[] = [
      (room) => (room.pots[0]!.state = ['Refunded']),
      (room) => (room.pots[0]!.state = ['Broken', { finder: 'G', how: 'admin', at: 1n }]),
      (room) => (room.pots[0]!.ends = BigInt(room.time)),
    ];
    for (const change of changes) assert.equal(await again({}, {}, change), 2);
  });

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

  test('it cancels the rest of 171 offers without the old keys', async () => {
    const room = used();
    room.balance = 2n ** 62n;
    room.offers.clear();
    for (let id = 0; id < 171; id++) room.offers.set(String(id), '1');
    const fresh = Keypair.random();
    await run(room, { fresh }, 'swap');
    assert.equal(room.offers.size, 101);
    assert.deepEqual([...room.signers.keys()], [fresh.publicKey()]);
    await run(room, { fresh, keys: [] });
    assert.deepEqual(await waysInto(room), []);
    assert.equal(room.pots.length, 1);
  });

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

  refuses(
    'a token whose contract obeys another one',
    /cannot seal this: the account \w+ may make more/,
    (room) => {
      room.admin = someone();
    },
  );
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
  test('anything on mainnet, before it asks a single question', async () => {
    const room = used();
    room.network.name = 'mainnet';
    await assert.rejects(run(room), /works on testnet only/);
    assert.deepEqual(room.landed, []);
    assert.equal(room.asked, 0);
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

suite('the plan of a seal', () => {
  const NOW = 1_800_000_000;
  const DAY = 86_400;
  const fresh = Keypair.random();
  const plan = {
    fresh: fresh.secret(),
    refundTo: HOME,
    xlm: '1000000000',
    days: 30,
    ends: NOW + 30 * DAY,
    spenders: ['GPARTNER'],
  };

  test('keeps its end, however late somebody goes on with it', () => {
    assert.equal(endOf(30, NOW), plan.ends);
    assert.equal(endOf(30, NOW + 7 * DAY, plan), plan.ends);
    // Unless they ask for something else, or it is over.
    assert.equal(endOf(31, NOW + DAY, plan), NOW + 32 * DAY);
    assert.equal(endOf(30, plan.ends, plan), plan.ends + 30 * DAY);
  });

  test('asks for the same after it was written down and read again', () => {
    const { fresh: key, ...options } = optionsOf(JSON.parse(JSON.stringify(plan)));
    assert.equal(key.publicKey(), fresh.publicKey());
    const pot = { xlm: 1_000_000_000n, ends: plan.ends };
    assert.deepEqual(options, { refundTo: HOME, pot, spenders: ['GPARTNER'] });
    assert.equal(optionsOf({ ...plan, most: '5' }).pot?.most, 5n);
  });
});
