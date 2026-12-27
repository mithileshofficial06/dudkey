import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import { Keypair } from '@stellar/stellar-sdk';
import census from '../data/mainnet-census.json' with { type: 'json' };
import type { Census } from '../src/census.ts';
import {
  type Findings,
  find,
  fullWeight,
  inWords,
  siblings,
  tiedUp,
  wordWeight,
  workingSigners,
} from '../src/find.ts';
import { type AccountEntry, MAINNET, Net, TESTNET } from '../src/network.ts';
import { whoCan } from '../src/signers.ts';
import { parseToken } from '../src/token.ts';
import { COUNT, Pretend } from './pretend.ts';
import { recorded } from './recorded.ts';

suite('tokens as they were on the real networks', () => {
  const look = (name: string, network: typeof MAINNET, token: string): Promise<Findings> =>
    recorded(name, () => find(new Net(network), parseToken(token)));

  test('USDC: its owners can make more in three ways', async () => {
    const token = 'USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN';
    const { ways } = await look('usdc', MAINNET, token);
    assert.deepEqual(
      ways.map(({ way }) => way),
      ['sign', 'admin', 'offer'],
    );
    assert.equal(
      inWords(ways[0]!),
      '4 signers still count for the issuer, and any 2 of them together can make more',
    );
  });

  test('AQUA: nobody can make more', async () => {
    const token = 'AQUA:GBNZILSTVQZ4R7IKQDGHYGY2QXL5QOFJYQMXPKWRRM5PAV7Y4M67AQUA';
    // No allowance from before the count can hide.
    const found = await look('aqua', { ...MAINNET, census: census as Census }, token);
    assert.deepEqual(found.ways, []);
    assert.equal(found.complete, true);
  });

  test('NLT: the issuer is locked, but its old offer still sells', async () => {
    const token = 'NLT:GAX25ZVO4JVPEDK3R7EUFCGVI5XCOQGMVGQNZVFLGY2RWTBIQBW2ZNLT';
    const { ways } = await look('nlt', MAINNET, token);
    assert.deepEqual(ways.map(inWords), [
      'an open offer makes 8,430,418,794.4736658 more for 1 SDEXEX each',
    ]);
  });

  test('BLND: the issuer is locked, but the contract obeys another one', async () => {
    const token = 'BLND:GDJEHTBE6ZHUXSWFI642DCGLUOECLHPF3KSXHPXTSTJ7E3JF6MQ5EZYY';
    const { ways } = await look('blnd', MAINNET, token);
    assert.deepEqual(ways, [
      { way: 'admin', who: 'CCOQM6S7ICIUWA225O5PSJWUBEMXGFSSW2PQFO6FP4DQEKMS5DASRGRR' },
    ]);
  });

  test('CENTUS: the issuer was deleted, so its old key can open it again', async () => {
    const token = 'CENTUS:GAKMVPHBET4T7DPN32ODVSI4AA3YEZX2GHGNNSBGFNRQ6QEVKFO4MNDZ';
    const { ways } = await look('centus', MAINNET, token);
    assert.deepEqual(ways, [{ way: 'reopen' }]);
  });

  test('locked by the book on testnet: an allowance and an offer are left', async () => {
    const token = 'OLDKEY:GDZS7U5N4URKDLW2Z3X6KG5STWBSWIXFNHP7PQIILHVCFL77AONWPWNB';
    const { ways, complete } = await look('by-the-book', TESTNET, token);
    assert.deepEqual(ways.map(inWords), [
      'an open offer makes 5,000 more for 0.01 XLM each',
      'GDIDXPOCLXZTF6KMND6L6U64DKM24IWMTYI7MQUGUIRH64SUC2EKMISR may make 999,999.9999999 more, until ledger 6443314',
    ]);
    // The network still remembers the day this issuer was made, so nothing is hidden.
    assert.equal(complete, true);
  });
});

suite('what the scanner cannot know', () => {
  const HALF_A_YEAR_AGO = 1_000_000;
  const look = (room: Pretend) => room.run(() => find(room.net, room.token));

  test('an allowance from last month may hide, unless the issuer is only days old', async () => {
    const room = new Pretend();
    assert.equal((await look(room)).complete, true);
    room.young = false;
    assert.equal((await look(room)).complete, false);
  });

  test('all allowances are dead when the lock is older than any of them', async () => {
    const room = new Pretend();
    room.young = false;
    room.signers.clear();
    assert.equal((await look(room)).complete, false);
    room.touched = HALF_A_YEAR_AGO;
    assert.equal((await look(room)).complete, true);
  });

  test('nobody could allow anything since the census if the lock is older', async () => {
    const room = new Pretend();
    room.young = false;
    room.signers.clear();
    const { touched } = room;
    room.network.census = { ...COUNT, ledger: touched };
    assert.equal((await look(room)).complete, true);
    room.touched++;
    assert.equal((await look(room)).complete, false);
  });

  test('nobody searches the days after a lock, which can have no new allowance', async () => {
    const room = new Pretend();
    room.getHealth = async () => ({ oldestLedger: 4_960_000, latestLedger: 5_000_000 });
    let lists = 0;
    const { getEvents } = room;
    room.getEvents = async () => {
      lists++;
      return getEvents.call(room);
    };
    /** How many lists of events somebody asks for, each of 10,000 ledgers. */
    const asked = async () => {
      lists = 0;
      await look(room);
      return lists;
    };
    assert.equal(await asked(), 4);
    room.signers.clear();
    room.touched = 4_975_000;
    assert.equal(await asked(), 2);
    room.touched = 4_950_000;
    assert.equal(await asked(), 0, 'all that is on record happened after the lock');
    room.touched = 4_975_000;
    room.network.census = { ...COUNT, ledger: 4_975_000 };
    assert.equal(await asked(), 0, 'the census has read all that there was at the lock');
  });

  test('an old allowance shows up if the census knows of it', async () => {
    const room = new Pretend();
    const partner = Keypair.random().publicKey();
    room.signers.clear();
    room.allowances.set(partner, 70n);
    room.forgetful = true;
    assert.deepEqual((await look(room)).ways, []);
    const ways = [{ way: 'allowance', spender: partner }];
    const leaking = [{ token: `ROOM:${room.issuer}`, holders: 1, ways }];
    room.network.census = { ...COUNT, leaking };
    const [found] = (await look(room)).ways;
    assert.equal(found?.way === 'allowance' && found.spender, partner);
  });

  test('a key that still counts can allow something without touching its account', async () => {
    const room = new Pretend();
    room.young = false;
    room.touched = HALF_A_YEAR_AGO;
    assert.equal((await look(room)).complete, false);
  });

  test('says when nobody can hold the token before its issuer has said yes', async () => {
    const room = new Pretend();
    assert.equal((await look(room)).approves, false);
    room.flags = 0b0010; // The issuer can freeze a holder, but does not choose them.
    assert.equal((await look(room)).approves, false);
    room.flags = 0b1011;
    assert.equal((await look(room)).approves, true);
  });

  test('Horizon is asked again until it has caught up', async () => {
    const room = new Pretend();
    room.signers.clear();
    room.ghosts = new Map([['66', '1']]);
    assert.deepEqual((await look(room)).ways, []);
  });
});

suite('the other tokens of an issuer', () => {
  const look = (room: Pretend) => room.run(() => siblings(room.net, room.token));

  for (const count of [0, 1, 199, 200, 201, 450]) {
    test(`all ${count} of them`, async () => {
      const room = new Pretend();
      room.siblings = Array.from({ length: count }, (_, i) => `S${i}`);
      assert.deepEqual(await look(room), room.siblings);
    });
  }

  test('are not known if a page is missing', async () => {
    const room = new Pretend();
    room.siblings = Array.from({ length: 300 }, (_, i) => `S${i}`);
    room.silent = /cursor=200/;
    await assert.rejects(look(room), /Horizon said 400/);
  });
});

suite('several servers behind one address', () => {
  test('nothing in a report is older than the lock that it saw', async () => {
    const room = new Pretend();
    const asked: number[] = [];
    const ask = room.ask.bind(room);
    room.ask = (question, since = 0) => {
      asked.push(since);
      return ask(question);
    };
    room.allowances.set(Keypair.random().publicKey(), 1n);
    await room.run(() => find(room.net, room.token));
    // The issuer first. The events and the allowances have to be as new as that.
    assert.deepEqual(asked, [0, 5_000_000, 5_000_000]);
  });

  test('one that lags behind is passed over before it lists all events', async () => {
    const room = new Pretend();
    let lists = 0;
    room.getHealth = async () => ({ oldestLedger: 4_995_000, latestLedger: 4_999_999 });
    room.getEvents = async () => {
      lists++;
      return { events: [], cursor: '', latestLedger: 4_999_999 };
    };
    await room.run(() => find(room.net, room.token));
    assert.equal(lists, 0);
  });

  test('a list of events is as old as the slowest of them', async () => {
    const room = new Pretend();
    const answers: unknown[] = [];
    const ask = room.ask.bind(room);
    room.ask = async (question) => {
      const answer = await ask(question);
      answers.push(answer);
      return answer;
    };
    const { getEvents } = room;
    room.getEvents = async () => ({ ...(await getEvents.call(room)), latestLedger: 4_999_990 });
    await room.run(() => find(room.net, room.token));
    const events = answers.find((one) => Object(one).spenders);
    assert.equal(Object(events).latestLedger, 4_999_990);
  });
});

suite('who can sign', () => {
  const [ME, YOU, ALL] = ['GME', 'GYOU', 'GALL'];
  const account = (thresholds: string, signers: [string, number][] = []): AccountEntry => ({
    account_id: ME,
    seq_num: '1',
    balance: '0',
    flags: 0,
    thresholds,
    signers: signers.map(([key, weight]) => ({ key, weight })),
    num_sub_entries: signers.length,
    ext: 'v0',
  });
  const keys = (entry: AccountEntry) => workingSigners(entry).map(({ key }) => key);

  test('a new account has its own key', () => {
    assert.deepEqual(keys(account('01000000')), [ME]);
  });

  test('without weight nobody can', () => {
    assert.deepEqual(keys(account('00000000')), []);
  });

  test('a second signer still counts after the first was turned off', () => {
    assert.deepEqual(keys(account('00000000', [[YOU, 1]])), [YOU]);
  });

  test('together they must weigh enough for a payment or for new rules', () => {
    const two: [string, number][] = [[YOU, 1]];
    assert.deepEqual(keys(account('01030303', two)), []);
    assert.deepEqual(keys(account('01030203', two)), [ME, YOU]);
    assert.deepEqual(keys(account('01030302', two)), [ME, YOU]);
  });

  test('a signed transaction and a secret word are signers too', () => {
    const entry = account('00000000', [
      ['TALL', 1],
      ['XALL', 1],
      [ALL, 0],
    ]);
    assert.deepEqual(
      workingSigners(entry).map(({ kind }) => kind),
      ['transaction signed in advance', 'secret word'],
    );
  });

  test('changing everything takes the highest weight, and never nothing', () => {
    assert.equal(fullWeight(account('01000000')), 1);
    assert.equal(fullWeight(account('01010203')), 3);
    assert.equal(fullWeight(account('01010502')), 5);
  });

  test('the word of an account takes the weight of a payment', () => {
    assert.equal(wordWeight(account('01000000')), 1);
    assert.equal(wordWeight(account('01010203')), 2);
    assert.equal(wordWeight(account('01010502')), 5);
  });

  test('reserves, sponsors and offers tie up XLM', () => {
    const plain = account('01000000', [[YOU, 1]]);
    assert.equal(tiedUp(plain), 15_000_000n);
    const sponsored = { v2: { num_sponsored: 1, num_sponsoring: 3 } };
    const ext = { v1: { liabilities: { selling: '7' }, ext: sponsored } };
    assert.equal(tiedUp({ ...plain, ext }), 25_000_007n);
  });
});

suite('how many of its keys an issuer needs', () => {
  const who = (need: number, ...weights: number[]) =>
    whoCan({
      way: 'sign',
      need,
      signers: weights.map((weight, at) => ({ key: `G${at}`, kind: 'key', weight })),
    });

  test('is one only if each of them is enough', () => {
    assert.equal(who(1, 1, 1), 'each of them alone');
    assert.equal(who(2, 1, 1, 1, 1), 'any 2 of them together');
    assert.equal(who(2, 1, 1), 'only all of them together');
  });

  test('is a number only if it does not matter which ones', () => {
    assert.equal(who(5, 3, 3, 4), 'any 2 of them together');
    assert.equal(who(5, 1, 2, 5), 'those with a weight of 5 together');
  });
});
