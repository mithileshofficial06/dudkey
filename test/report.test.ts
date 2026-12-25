import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import { Keypair } from '@stellar/stellar-sdk';
import type { Way } from '../src/find.ts';
import type { Net } from '../src/network.ts';
import { type Pot, readPots } from '../src/pot.ts';
import { investigate } from '../src/proof.ts';
import { homeOf, inspect, judge, toJson } from '../src/report.ts';
import { COUNT, Pretend } from './pretend.ts';

const ISSUER = 'GISSUER';
const NEXT_YEAR = Date.now() / 1000 + 31_536_000;

const pot = (change: Partial<Pot> = {}): Pot => ({
  issuer: ISSUER,
  funder: ISSUER,
  refundTo: 'GHOME',
  most: 1000n,
  xlm: 100n,
  ends: NEXT_YEAR,
  state: 'open',
  ...change,
});
const SIGN: Way = { way: 'sign', signers: [{ key: ISSUER, kind: 'key', weight: 1 }], need: 1 };
const REOPEN: Way = { way: 'reopen' };
const BROKEN = pot({ state: 'broken', broken: { finder: 'GFINDER', how: 'allowance', at: 1 } });

suite('the home of a token', () => {
  const { token } = new Pretend();
  const net = (account: () => Promise<unknown>) => ({ account }) as unknown as Net;
  const knows = () => net(async () => ({}));
  const knowsNothing = () => net(async () => undefined);
  const isDown = () => net(() => Promise.reject(new Error('Nobody answers')));

  test('is mainnet if that knows the issuer, whatever testnet says', async () => {
    const mainnet = knows();
    for (const testnet of [knows(), knowsNothing(), isDown()]) {
      assert.equal(await homeOf(token, mainnet, testnet), mainnet);
    }
  });

  test('is testnet if only testnet knows the issuer', async () => {
    const [mainnet, testnet] = [knowsNothing(), knows()];
    assert.equal(await homeOf(token, mainnet, testnet), testnet);
    assert.equal(await homeOf(token, mainnet, knowsNothing()), mainnet);
  });

  test('is not guessed', async () => {
    await assert.rejects(homeOf(token, knowsNothing(), isDown()), /Nobody answers/);
    await assert.rejects(homeOf(token, isDown(), knows()), /Nobody answers/);
  });
});

suite('the verdict', () => {
  const says = (verdict: string, what: string, ways: Way[], pots: Pot[] = []) =>
    test(`${verdict}: ${what}`, () => assert.equal(judge(ways, pots, ISSUER, 1000n), verdict));

  says('sealed', 'no way in, and the issuer put money on it', [], [pot()]);
  says('sealed', 'a later pot counts after a broken one', [], [BROKEN, pot()]);
  says('locked', 'no way in, and no money', []);
  says('locked', 'somebody else put money on it', [], [pot({ funder: 'GOTHER' })]);
  says('locked', 'the money may leave at any time', [], [pot({ ends: 1 })]);
  says('locked', 'more exists than was promised', [], [pot({ most: 999n })]);
  says('leaking', 'the issuer is locked, but there is a way', [REOPEN], [pot()]);
  says('open', 'the issuer can sign', [SIGN, REOPEN], [pot()]);
  says('broken', 'somebody took the money of the issuer', [REOPEN], [BROKEN]);
});

suite('the report', () => {
  const read = (room: Pretend) => room.run(() => inspect(room.net, room.token));

  test('has everything in one place', async () => {
    const room = new Pretend();
    room.signers.clear();
    room.pots.push({
      funder: room.issuer,
      refund_to: room.issuer,
      most: 10_000_000_000n,
      xlm: 5n,
      ends: BigInt(Math.ceil(NEXT_YEAR)),
    });
    const report = await read(room);
    assert.equal(report.verdict, 'sealed');
    assert.equal(report.token, `ROOM:${room.issuer}`);
    assert.equal(report.supply, 10_000_000_000n);
    assert.equal(report.trustlines, 4);
    const plain = JSON.parse(toJson(report));
    assert.equal(plain.supply, '1000');
    assert.equal(plain.pots[0].most, '1000');
  });

  test('has what the website of the team promises', async () => {
    const room = new Pretend();
    const token = `ROOM:${room.issuer}`;
    const found = { site: 'room.example', most: '999.5', readAt: '2026-12-24T00:00:00Z' };
    const promised = [{ token, supply: '1000', locked: false, ...found }];
    room.network.census = { ...COUNT, promised };
    const report = await read(room);
    assert.equal(report.promised?.most, 9_995_000_000n);
    assert.deepEqual(JSON.parse(toJson(report)).promised, found);
    room.network.census = COUNT;
    assert.equal((await read(room)).promised, undefined);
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
});

suite('what to bring against a pot', () => {
  const PROMISE = { most: 10_000_000_000n };
  const ask = (room: Pretend, who?: string) =>
    room.run(async () => (await investigate(room.net, room.token, who)).proofFor(PROMISE));

  test('the own key, if it still signs', async () => {
    const room = new Pretend();
    room.holders.set('GHOLDER', '1000');
    assert.deepEqual(await ask(room, room.issuer), { by: 'issuer', to: 'GHOLDER' });
    assert.equal(await ask(room, Keypair.random().publicKey()), undefined);
    assert.equal(await ask(room), undefined);
  });

  test('an allowance, if the claimer has one', async () => {
    const room = new Pretend();
    const partner = Keypair.random().publicKey();
    room.signers.clear();
    room.holders.set('GHOLDER', '1000');
    room.allowances.set(partner, 5n);
    const proof = { by: 'allowance', spender: partner, to: 'GHOLDER' };
    assert.deepEqual(await ask(room, partner), proof);
  });

  test('too many units, or another admin, without any key', async () => {
    const room = new Pretend();
    room.holders.set('GRICH', '900').set('GPOOR', '100.0000001');
    assert.deepEqual(await ask(room), { by: 'holders', holders: ['GRICH', 'GPOOR'] });
    room.admin = Keypair.random().publicKey();
    assert.deepEqual(await ask(room), { by: 'admin' });
  });
});
