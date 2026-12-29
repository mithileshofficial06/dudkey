import assert from 'node:assert/strict';
import { type TestContext, suite, test } from 'node:test';
import { decideAbout } from '../src/decide.ts';
import { getJson, ifKnown, pagesOf } from '../src/horizon.ts';
import { type Net, TESTNET } from '../src/network.ts';
import { NoSuchTransaction, readReceipt } from '../src/receipt.ts';
import { Pretend } from './pretend.ts';

/** How Horizon itself says that it has never heard of an account or a transaction. */
const unknown = () =>
  Response.json(
    { type: 'https://stellar.org/horizon-errors/not_found', status: 404 },
    { status: 404 },
  );
/** The same number from whatever stands in front of it. */
const lost = () => new Response('<h1>404 Not Found</h1>', { status: 404 });
const list = (...records: object[]) =>
  Response.json({ _embedded: { records } }, { headers: { 'latest-ledger': '5000000' } });

/** Whoever waits before the next try does not have to here. */
const hurry = (t: TestContext) =>
  t.mock.method(globalThis, 'setTimeout', (done: () => void) => queueMicrotask(done));

/** Horizon gives these answers, the last one again and again. */
function answers(t: TestContext, ...all: (() => Response)[]): () => number {
  let asked = 0;
  hurry(t);
  t.mock.method(globalThis, 'fetch', async () => all[Math.min(asked++, all.length - 1)]!());
  return () => asked;
}

suite('a 404 from Horizon', () => {
  test('is never an empty list', async (t) => {
    const asked = answers(t, lost, unknown, () => list({ id: '7' }));
    const { value } = await pagesOf('https://horizon.example/offers').next();
    assert.deepEqual(value, [{ id: '7' }]);
    assert.equal(asked(), 3);
  });

  test('is an error if it does not go away', async (t) => {
    answers(t, lost);
    await assert.rejects(getJson('https://horizon.example/offers'), /Horizon said 404/);
    // Somebody else has said it, so nobody knows whether there is such an account.
    await assert.rejects(ifKnown('https://horizon.example/accounts/G'), /Horizon said 404/);
  });

  test('is an answer about an account, if Horizon says it itself', async (t) => {
    const asked = answers(t, unknown);
    assert.equal(await ifKnown('https://horizon.example/accounts/G'), undefined);
    assert.equal(asked(), 1);
  });

  test('does not hide an open offer of an issuer', async (t) => {
    const room = new Pretend();
    room.signers.set(room.issuer, 0);
    room.offers.set('7', '500');
    const { yes, report } = await room.run(async () => {
      const horizon = globalThis.fetch;
      let isLost = false;
      hurry(t);
      t.mock.method(globalThis, 'fetch', async (url: string) => {
        if (isLost || !url.includes(`/accounts/${room.issuer}/offers`)) return horizon(url);
        isLost = true;
        return lost();
      });
      return decideAbout(room.net, room.token, { days: 30, xlm: 0n });
    });
    assert.equal(yes, false);
    assert.deepEqual(
      report.ways.map(({ way }) => way),
      ['offer'],
    );
  });
});

suite('a line that is down', () => {
  const dead = () => {
    throw new TypeError('fetch failed');
  };
  /** It has begun to answer, and then nothing more comes. */
  const cut = () => new Response('{"_embedded":{"rec', { headers: { 'latest-ledger': '5000000' } });

  test('may come back within half a minute', async (t) => {
    const asked = answers(t, dead, cut, dead, dead, cut, dead, dead, () => list({ id: '7' }));
    const { value } = await pagesOf('https://horizon.example/offers').next();
    assert.deepEqual(value, [{ id: '7' }]);
    assert.equal(asked(), 8);
  });

  test('is never an answer', async (t) => {
    for (const nothing of [dead, cut]) {
      answers(t, nothing);
      const asked = ifKnown('https://horizon.example/accounts/G');
      await assert.rejects(asked, /^Error: The network gave no answer$/);
      t.mock.restoreAll();
    }
  });
});

suite('a receipt', () => {
  const ask = async () => ({ status: 'NOT_FOUND' });
  const net = { network: TESTNET, ask } as unknown as Net;
  const entry = {
    hash: 'ab',
    successful: true,
    ledger: 7,
    created_at: '2026-12-27T00:00:00Z',
    fee_account: 'GPAYER',
    fee_charged: '100',
    operation_count: 1,
  };
  const paid = {
    id: '1',
    type: 'payment',
    source_account: 'GPAYER',
    from: 'GPAYER',
    to: 'GOTHER',
    asset_type: 'native',
    amount: '40.0000000',
  };
  /** What Horizon says about the operations of a transaction that it knows, one answer after the other. */
  const read = (t: TestContext, ...told: (() => Response)[]) => {
    hurry(t);
    t.mock.method(globalThis, 'fetch', async (url: string) =>
      url.includes('/operations') ? (told.shift() ?? lost)() : Response.json(entry),
    );
    return readReceipt(net, 'ab');
  };

  test('waits for the operations of a transaction', async (t) => {
    // The first one is what Horizon says while it is still at it.
    const { moves } = await read(t, unknown, lost, () => list(paid));
    assert.deepEqual(moves, [{ amount: '40', asset: 'XLM', from: 'GPAYER', to: 'GOTHER' }]);
  });

  test('is not made if they are missing, or not all there', async (t) => {
    await assert.rejects(read(t), /Horizon said 404/);
    await assert.rejects(
      read(t, () => list()),
      /not told us each operation/,
    );
  });

  test('is not there for a transaction that nobody has sent', async (t) => {
    answers(t, unknown);
    await assert.rejects(readReceipt(net, 'ab'), NoSuchTransaction);
  });
});
