import assert from 'node:assert/strict';
import { type TestContext, suite, test } from 'node:test';
import { Keypair, rpc } from '@stellar/stellar-sdk';
import type { Census } from '../src/census.ts';
import { HOLDERS_AT_ONCE, type Way } from '../src/find.ts';
import { MAINNET, Net, TESTNET, val } from '../src/network.ts';
import { type Pot, readPots, stands } from '../src/pot.ts';
import { investigate } from '../src/proof.ts';
import {
  NoSuchToken,
  type Verdict,
  backingOf,
  homeOf,
  inspect,
  judge,
  toJson,
} from '../src/report.ts';
import { COUNT, Pretend } from './pretend.ts';

const ISSUER = 'GISSUER';
const NOW = 1_800_000_000;
const SUPPLY = 1000n;

const pot = (change: Partial<Pot> = {}): Pot => ({
  issuer: ISSUER,
  funder: ISSUER,
  refundTo: 'GHOME',
  most: SUPPLY,
  xlm: 100n,
  ends: NOW + 1,
  state: 'open',
  ...change,
});
const SIGN: Way = { way: 'sign', signers: [{ key: ISSUER, kind: 'key', weight: 1 }], need: 1 };
const REOPEN: Way = { way: 'reopen' };
const BROKEN = pot({ state: 'broken', broken: { finder: 'GFINDER', how: 'allowance', at: 1 } });

suite('the home of a token', () => {
  const { token } = new Pretend();
  /** What a network knows: the token, its issuer. Or it does not answer. */
  type Knows = { token?: true; issuer?: true } | 'nothing at all';
  const home = async (t: TestContext, onMainnet: Knows, onTestnet: Knows) => {
    const net = (network: typeof MAINNET, knows: Knows): Net => {
      const account = async () => {
        if (knows === 'nothing at all') throw new Error('Nobody answers');
        return knows.issuer && {};
      };
      return { network, account } as unknown as Net;
    };
    t.mock.method(globalThis, 'fetch', async (url: string) => {
      const knows = url.startsWith(MAINNET.horizon) ? onMainnet : onTestnet;
      if (knows === 'nothing at all') return new Response('', { status: 400 });
      const none = '0.0000000';
      const lines = { authorized: 1, authorized_to_maintain_liabilities: 0, unauthorized: 0 };
      const balances = {
        authorized: none,
        authorized_to_maintain_liabilities: none,
        unauthorized: none,
      };
      const [claimable_balances_amount, liquidity_pools_amount, contracts_amount] =
        Array(3).fill(none);
      const amounts = { claimable_balances_amount, liquidity_pools_amount, contracts_amount };
      const records = knows.token ? [{ accounts: lines, balances, ...amounts }] : [];
      return Response.json({ _embedded: { records } });
    });
    return (await homeOf(token, net(MAINNET, onMainnet), net(TESTNET, onTestnet))).network.name;
  };
  const both = { token: true, issuer: true } as const;

  test('is mainnet if that knows the token, whatever testnet says', async (t) => {
    for (const testnet of [both, {}, 'nothing at all'] as const) {
      assert.equal(await home(t, both, testnet), 'mainnet');
      // The issuer may be gone. Its token is not.
      assert.equal(await home(t, { token: true }, testnet), 'mainnet');
    }
  });

  test('is testnet if only testnet knows it, even if the same key has an account on both', async (t) => {
    assert.equal(await home(t, {}, both), 'testnet');
    assert.equal(await home(t, { issuer: true }, both), 'testnet');
    assert.equal(await home(t, { issuer: true }, { token: true }), 'testnet');
  });

  test('is where the issuer is, as long as nobody has any of the token', async (t) => {
    assert.equal(await home(t, { issuer: true }, { issuer: true }), 'mainnet');
    assert.equal(await home(t, {}, { issuer: true }), 'testnet');
    assert.equal(await home(t, {}, {}), 'mainnet');
  });

  test('is not guessed', async (t) => {
    await assert.rejects(home(t, {}, 'nothing at all'), /Horizon said 400/);
    await assert.rejects(home(t, 'nothing at all', both), /Horizon said 400/);
  });
});

suite('the money that counts', () => {
  const sum = (...pots: Pot[]) => backingOf(pots, ISSUER, SUPPLY, NOW);

  test('stands behind the supply of today, and has to stay', () => {
    const counts = pot({ xlm: 1n });
    const none = { issuer: 0n, others: 0n };
    const not = [
      pot({ xlm: 99n, most: SUPPLY - 1n }),
      pot({ xlm: 99n, ends: NOW }),
      pot({ xlm: 99n, state: 'refunded' }),
      BROKEN,
    ];
    for (const one of not) assert.deepEqual(sum(one), none);
    assert.deepEqual(sum(counts, ...not), { issuer: 1n, others: 0n, until: NOW + 1 });
  });

  test('is counted apart if it is not the money of the issuer', () => {
    const other = pot({ funder: 'GEXCHANGE', xlm: 7n, ends: NOW + 9 });
    assert.deepEqual(sum(other), { issuer: 0n, others: 7n, until: NOW + 9 });
    assert.deepEqual(sum(other, pot()), { issuer: 100n, others: 7n, until: NOW + 1 });
  });

  test('goes by the clock of the network, to the second', () => {
    assert.ok(stands(pot({ ends: NOW }), NOW - 1));
    assert.ok(!stands(pot({ ends: NOW }), NOW));
  });
});

suite('the verdict', () => {
  const says = (
    verdict: Verdict,
    what: string,
    ways: Way[],
    pots: Pot[] = [],
    { complete = true } = {},
  ) =>
    test(`${verdict}: ${what}`, () => {
      const backing = backingOf(pots, ISSUER, SUPPLY, NOW);
      const own = pots.filter(({ funder }) => funder === ISSUER);
      const breaches = own.filter(({ state }) => state === 'broken').length;
      assert.equal(judge({ ways, complete, backing, breaches }), verdict);
    });
  const other = pot({ funder: 'GOTHER' });
  const partly = { complete: false };

  says('sealed', 'no way in, and the issuer put money on it', [], [pot()]);
  says('sealed', 'a later pot counts after a broken one', [], [BROKEN, pot()]);
  says('backed', 'no way in, and somebody else put money on it', [], [other]);
  says('locked', 'no way in, and no money', []);
  says('locked', 'the money may leave at any time', [], [pot({ ends: NOW })]);
  says('locked', 'more exists than was promised', [], [pot({ most: SUPPLY - 1n })]);
  says('unsure', 'no way in, but we could not look everywhere', [], [], partly);
  says('unsure', 'and no money makes up for that', [], [pot(), other], partly);
  says('leaking', 'the issuer is locked, but there is a way', [REOPEN], [pot(), other]);
  says('leaking', 'a way counts, wherever we could not look', [REOPEN], [], partly);
  says('open', 'the issuer can sign', [SIGN, REOPEN], [pot()]);
  says('broken', 'somebody took the money of the issuer', [REOPEN], [BROKEN]);
  says('broken', 'and we could not look everywhere since', [], [BROKEN, pot()], partly);
  says(
    'locked',
    'what others lost was not the promise of the issuer',
    [],
    [{ ...BROKEN, funder: 'GOTHER' }],
  );
});

suite('the report', () => {
  const read = (room: Pretend) => room.run(() => inspect(room.net, room.token));
  /** A locked room with 1,000 units and a pot of its issuer. */
  const sealed = () => {
    const room = new Pretend();
    room.signers.clear();
    room.pots.push({
      funder: room.issuer,
      refund_to: room.issuer,
      most: 10_000_000_000n,
      xlm: 5n,
      ends: BigInt(room.time + 1000),
    });
    return room;
  };

  test('has everything in one place', async () => {
    const room = sealed();
    const report = await read(room);
    assert.equal(report.version, 1);
    assert.equal(report.verdict, 'sealed');
    assert.equal(report.token, `ROOM:${room.issuer}`);
    assert.equal(report.time, room.time);
    assert.equal(report.supply, 10_000_000_000n);
    assert.equal(report.trustlines, 4);
    assert.deepEqual(report.backing, { issuer: 5n, others: 0n, until: room.time + 1000 });
    const plain = JSON.parse(toJson(report));
    assert.equal(plain.supply, '1000');
    assert.equal(plain.pots[0].most, '1000');
    assert.equal(plain.backing.issuer, '0.0000005');
  });

  test('says how many there can be at most, if anything limits that', async () => {
    const limit = async (change: (room: Pretend) => void) => {
      const room = sealed();
      change(room);
      return (await read(room)).limit;
    };
    const thief = Keypair.random().publicKey();
    assert.equal(await limit(() => {}), 10_000_000_000n);
    const left = await limit((room) => {
      room.offers.set('7', '500').set('8', '0.0000001');
      room.allowances.set(thief, 2n);
    });
    assert.equal(left, 15_000_000_003n);
    assert.equal(await limit((room) => (room.admin = thief)), undefined);
    assert.equal(await limit((room) => room.signers.set(thief, 1)), undefined);
    // Where we could not look, there may be more.
    assert.equal(await limit((room) => (room.young = false)), undefined);
  });

  test('has nothing in it that is older than what it says of the issuer', async () => {
    const room = sealed();
    const questions: string[] = [];
    const { now, ask } = { now: room.now.bind(room), ask: room.ask.bind(room) };
    room.now = () => {
      questions.push('clock');
      return now();
    };
    room.ask = (question, since = 0) => {
      questions.push(`since ${since}`);
      return ask(question);
    };
    await read(room);
    const [clock, issuer, ...others] = questions;
    assert.deepEqual([clock, issuer], ['clock', 'since 0']);
    // The list of events, and the pots.
    assert.deepEqual(others, ['since 5000000', 'since 5000000']);
  });

  test('asks for the issuer again if a ledger went by in the meantime', async () => {
    const room = sealed();
    const { getLedgerEntries } = room;
    let looks = 0;
    // It had an old key until just now.
    room.getLedgerEntries = async (...keys) => {
      const answer = await getLedgerEntries.apply(room, keys);
      const early = keys[0]!.type === 'account' && looks++ === 0;
      return early ? { ...answer, latestLedger: 4_999_999 } : answer;
    };
    const { ledger, verdict } = await read(room);
    assert.deepEqual([looks, ledger, verdict], [2, 5_000_000, 'sealed']);
  });

  test('goes by the clock of the network and not by ours', async () => {
    const room = sealed();
    room.time += 1000;
    assert.equal((await read(room)).verdict, 'locked');
  });

  test('keeps in mind what was broken, also after a new promise', async () => {
    const room = sealed();
    const [good] = room.pots;
    room.pots.unshift({ ...good!, state: ['Broken', { finder: 'G', how: 'allowance', at: 7n }] });
    const { verdict, breaches, pots } = await read(room);
    assert.equal(verdict, 'sealed');
    assert.equal(breaches, 1);
    assert.deepEqual(pots[0]!.broken, { finder: 'G', how: 'allowance', at: 7 });
  });

  test('has no pots after a reset of testnet', async () => {
    const room = sealed();
    room.wiped = true;
    const { verdict, pots } = await read(room);
    assert.equal(verdict, 'locked');
    assert.deepEqual(pots, []);
  });

  test('is not made if the pots cannot be read for another reason', async () => {
    const room = sealed();
    room.potsSay = 'budget exceeded';
    await assert.rejects(read(room), /budget exceeded/);
  });

  test('says when nobody has ever made the token', async (t) => {
    const room = new Pretend();
    room.gone = true;
    // Horizon has never heard of such an account, and an empty list for everything else.
    const unknown = { type: 'https://stellar.org/horizon-errors/not_found' };
    const headers = { 'latest-ledger': '5000000' };
    t.mock.method(globalThis, 'fetch', async (url: string) =>
      url.includes('/operations')
        ? Response.json(unknown, { status: 404 })
        : Response.json({ _embedded: { records: [] } }, { headers }),
    );
    await assert.rejects(inspect(room.net, room.token), NoSuchToken);
  });

  test('has what the website of the team promises', async () => {
    const room = new Pretend();
    const token = `ROOM:${room.issuer}`;
    const found = {
      site: 'room.example',
      kind: 'max' as const,
      most: '999.5',
      readAt: '2026-12-24T00:00:00Z',
      confirmed: true,
    };
    const promised = [{ token, supply: '1000', locked: false, ...found }];
    room.network.census = { ...COUNT, promised };
    const report = await read(room);
    assert.equal(report.promised?.most, 9_995_000_000n);
    assert.deepEqual(JSON.parse(toJson(report)).promised, found);
    room.network.census = COUNT;
    assert.equal((await read(room)).promised, undefined);
  });

  test('warns of a name that belongs to a larger token, however it is written', async () => {
    const room = new Pretend();
    const known = { token: `Room:${Keypair.random().publicKey()}`, holders: 5 };
    const namesake = async (names?: Census['names']) => {
      room.network.census = { ...COUNT, ...(names && { names }) };
      return (await read(room)).namesake;
    };
    // This one has four holders.
    assert.deepEqual(await namesake({ ROOM: known }), known);
    assert.equal(await namesake({ ROOM: { ...known, holders: 4 } }), undefined);
    assert.equal(await namesake({ ROOM: { token: `ROOM:${room.issuer}`, holders: 5 } }), undefined);
    assert.equal(await namesake({ OTHER: known }), undefined);
    assert.equal(await namesake(), undefined);
  });

  test('says each way in plain words', async () => {
    const plain = JSON.parse(toJson(await read(new Pretend())));
    assert.equal(plain.verdict, 'open');
    assert.equal(plain.ways[0].words, 'one key can still sign for the issuer');
  });
});

suite('the pots of a token', () => {
  /** A token with so many pots. The number of each is also its amount. */
  const withPots = (count: number) => {
    const room = new Pretend();
    for (let number = 0; number < count; number++) {
      const [funder, refund_to] = [room.issuer, room.issuer];
      room.pots.push({ funder, refund_to, most: 1n, xlm: BigInt(number), ends: 1n });
    }
    return room;
  };
  const inOrder = (pots: Pot[]) => pots.every(({ xlm }, number) => xlm === BigInt(number));

  test('come 200 at a time, so that worthless ones cannot hold up a page', async () => {
    const room = withPots(450);
    const pots = await readPots(room.net, room.token);
    assert.equal(pots.length, 450);
    assert.ok(inOrder(pots));
    assert.equal(room.asked, 4); // How many there are, and three times up to 200.
  });

  test('are complete, even if the network has put some away', async () => {
    const room = withPots(30);
    for (const number of [0, 7, 29]) room.away.add(number);
    const pots = await readPots(room.net, room.token);
    assert.equal(pots.length, 30);
    assert.ok(inOrder(pots));
    assert.deepEqual(await readPots(withPots(0).net, room.token), []);
  });

  test('are not counted by a server that has not seen the ledger of the report', async (t) => {
    const ledgers = [99, 100];
    const asked = t.mock.method(rpc.Server.prototype, 'simulateTransaction', async () => ({
      latestLedger: ledgers.shift(),
      result: { auth: [], retval: val.u32(0) },
    }));
    const net = Object.assign(new Net(TESTNET), { pause: 1 });
    assert.deepEqual(await readPots(net, new Pretend().token, 100), []);
    assert.equal(asked.mock.callCount(), 2);
  });
});

suite('what to bring against a pot', () => {
  const PROMISE = { most: 10_000_000_000n };
  const ask = (room: Pretend, ...mine: string[]) =>
    room.run(async () => (await investigate(room.net, room.token, mine)).against(PROMISE));
  /** The times when Horizon was asked who owns the token. */
  const lists = ({ urls }: Pretend) =>
    urls.filter((url) => url.includes('/accounts?asset=')).length;

  test('the own key, if it still signs', async () => {
    const room = new Pretend();
    room.holders.set('GHOLDER', '1000');
    const [stranger, other] = [1, 2].map(() => Keypair.random().publicKey()) as [string, string];
    const proof = { by: 'issuer', to: 'GHOLDER' };
    assert.deepEqual(await ask(room, room.issuer), { proof });
    assert.deepEqual(await ask(room, stranger, room.issuer), { proof });
    const nothing = { why: 'Nothing shows that the promise is false' };
    assert.deepEqual(await ask(room, stranger, other), nothing);
    assert.deepEqual(await ask(room), nothing);
  });

  test('an allowance, if the claimer has one', async () => {
    const room = new Pretend();
    const partner = Keypair.random().publicKey();
    room.signers.clear();
    room.holders.set('GHOLDER', '1000');
    room.allowances.set(partner, 5n);
    const proof = { by: 'allowance', spender: partner, to: 'GHOLDER' };
    assert.deepEqual(await ask(room, partner), { proof });
  });

  test('too many units, or another admin, without any key', async () => {
    const room = new Pretend();
    room.supply = '1000.0000001';
    room.holders.set('GPOOR', '100.0000001').set('GRICH', '900');
    assert.deepEqual(await ask(room), { proof: { by: 'holders', holders: ['GRICH', 'GPOOR'] } });
    room.admin = Keypair.random().publicKey();
    assert.deepEqual(await ask(room), { proof: { by: 'admin' } });
  });

  test('nobody reads who owns how much, unless that can prove something', async () => {
    const room = new Pretend();
    for (let i = 0; i < 1000; i++) room.holders.set(`G${i}`, '1');
    await ask(room);
    assert.equal(lists(room), 0);
    await ask(room, room.issuer);
    assert.equal(lists(room), 1);
  });

  test('a claim has room for 199 accounts, and they are the largest', async () => {
    const room = new Pretend();
    room.supply = '1250';
    for (let i = 1; i <= 450; i++) room.holders.set(`G${i}`, '1');
    // The last page has the one that makes the difference.
    room.holders.set('GLAST', '802.0000001');
    const found = await ask(room);
    assert.ok('proof' in found && found.proof.by === 'holders');
    assert.equal(found.proof.holders.length, HOLDERS_AT_ONCE);
    assert.equal(found.proof.holders[0], 'GLAST');
    assert.equal(lists(room), 3);
  });

  test('says how much is missing if these do not own enough', async () => {
    const room = new Pretend();
    room.supply = '1250';
    for (let i = 1; i <= 450; i++) room.holders.set(`G${i}`, '1');
    room.holders.set('GLAST', '802');
    const found = await ask(room);
    assert.ok('why' in found);
    assert.match(
      found.why,
      /^There are 1,250, more than the promised 1,000\. But a claim has room/,
    );
    assert.match(found.why, /for 199 accounts, and the largest own 1,000 together$/);
  });

  test('the unit goes to somebody who has room for it', async (t) => {
    const room = new Pretend();
    const line = { asset_code: 'ROOM', asset_issuer: room.issuer, is_authorized: true };
    const holders = [
      { account_id: 'GFULL', balances: [{ ...line, balance: '5', limit: '5' }] },
      {
        account_id: 'GFROZEN',
        balances: [{ ...line, balance: '5', limit: '9', is_authorized: false }],
      },
      {
        account_id: 'GBUSY',
        balances: [{ ...line, balance: '5', limit: '9', buying_liabilities: '4' }],
      },
      { account_id: 'GOOD', balances: [{ ...line, balance: '5', limit: '5.0000001' }] },
    ];
    const found = await room.run(async () => {
      const { against } = await investigate(room.net, room.token, [room.issuer]);
      t.mock.method(globalThis, 'fetch', async () =>
        Response.json({ _embedded: { records: holders } }),
      );
      return against(PROMISE);
    });
    assert.deepEqual(found, { proof: { by: 'issuer', to: 'GOOD' } });
  });
});
