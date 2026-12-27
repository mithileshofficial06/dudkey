import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import { Address, Asset, Keypair, StrKey, nativeToScVal, xdr } from '@stellar/stellar-sdk';
import race from '../evidence/deadlines.json' with { type: 'json' };
import evidence from '../evidence/receipts.json' with { type: 'json' };
import run from '../evidence/testnet-run.json' with { type: 'json' };
import { pretty, toUnits } from '../src/amount.ts';
import { type Net, TESTNET } from '../src/network.ts';
import { payoutOf, raceOf } from '../src/payout.ts';
import type { Pot } from '../src/pot.ts';
import {
  type Receipt,
  inWords,
  mayLackMoves,
  newUnits,
  parseHash,
  readReceipt,
  roleOf,
} from '../src/receipt.ts';
import { ON_SALE } from '../src/rooms.ts';
import { standOf } from '../src/story.ts';
import type { Sale } from '../src/warranty.ts';

const receipts = evidence.receipts as Receipt[];
const byHash = new Map(receipts.map((receipt) => [receipt.transaction, receipt]));
const xlm = (units: bigint) => `${pretty(units)} XLM`;

suite('the receipts of the recorded run', () => {
  test('are there for each of its transactions, and none says something else', () => {
    for (const { what, hash } of [...run.steps, ...run.warranty.trades]) {
      assert.ok(byHash.get(hash)?.ok, `${what}: ${hash}`);
    }
    for (const { id, answers } of run.attacks) {
      for (const [name, answer] of Object.entries(answers)) {
        if (!('hash' in answer) || !answer.hash) continue;
        assert.equal(byHash.get(answer.hash)?.ok, answer.ok, `${name}, ${id}`);
      }
    }
    assert.equal(inWords(byHash.get(run.refund)!).title, '1 XLM went back.');
  });

  // The motel, the page with the payouts and the README all tell this story with these numbers.
  test('say who got paid when the promise of BYBOOK broke', () => {
    const { sales, pot } = payoutOf(receipts, 'BYBOOK');
    const all = (key: 'units' | 'price' | 'atOnce' | 'kept') =>
      sales.map((sale) => pretty(sale[key])).join(' ');
    assert.equal(all('units'), '10,000 10,000 10,000');
    assert.equal(all('price'), '50 50 50');
    assert.equal(all('atOnce'), '10 10 10');
    assert.equal(all('kept'), '40 40 40');
    assert.deepEqual(
      sales.map(({ held }) => held),
      [false, false, false],
    );
    // The bounty is other money. It goes to whoever had the proof, and never to a buyer.
    assert.equal(xlm(pot.xlm), '100 XLM');
    const claim = byHash.get(pot.won!.transaction)!;
    const finder = claim.moves.find(({ asset }) => asset === 'XLM')!;
    assert.equal(finder.amount, '100');
    assert.equal(newUnits(claim), 1n);
    for (const { settled } of sales) {
      assert.notEqual(byHash.get(settled)!.moves[0]!.to, finder.to);
    }
  });

  test('say who got paid when the promise of SEALED held', () => {
    const { sales, pot } = payoutOf(receipts, 'SEALED');
    assert.deepEqual(
      sales.map(({ price, kept, held }) => [xlm(price), xlm(kept), held]),
      [['50 XLM', '40 XLM', true]],
    );
    assert.equal(pot.won, undefined);
  });

  // scripts/deadlines.ts has tried this, with four sales and one proof.
  test('say for which sales a proof counts', () => {
    const { proof, sales } = raceOf(receipts, 'INTIME');
    assert.deepEqual(
      sales.map(({ pot, until, held }) => [pot === proof.pot, proof.at < until, held]),
      [
        [true, false, true],
        [true, true, false],
        [true, true, false],
        [false, true, true],
      ],
    );
    // The first one was still waiting when the proof came. The seller got the rest all the same, and
    // its receipt must not say that nobody has ever taken the pot.
    const late = byHash.get(sales[0]!.settled)!;
    assert.ok(Date.parse(late.time) / 1000 > proof.at);
    assert.match(inWords(late).words, /When the time was over, nobody had taken the pot/);
    const told = sales.map(({ sale, held }) => [sale, held ? 'seller' : 'buyer']);
    assert.deepEqual(
      told,
      race.sales.map(({ number, got }) => [number, got]),
    );
    assert.throws(() => raceOf(receipts, 'SEALED'), /no proof about SEALED/);
  });

  test('do not mix up two tokens with the same name', () => {
    const told = payoutOf(receipts, 'BYBOOK');
    // The README links to transactions of older runs too, and each run has a BYBOOK of its own.
    const older = receipts
      .filter(({ token, contract }) => token === told.token && contract?.call === 'claim')
      .map((receipt) => ({ ...receipt, token: 'BYBOOK:GOLDER', transaction: 'an older one' }));
    assert.notEqual(older.length, 0);
    assert.deepEqual(payoutOf([...older, ...receipts], 'BYBOOK'), told);
  });

  test('do not count a payment that nobody can show', () => {
    const settled = ({ contract, sale }: Receipt) => contract?.call === 'settle' && sale;
    const without = receipts.filter((receipt) => !settled(receipt));
    assert.throws(() => payoutOf(without, 'BYBOOK'), /Nobody knows how sale \d+ ended/);
    assert.throws(() => payoutOf(receipts, 'NOSUCH'), /do not say who bought NOSUCH/);
  });

  test('know how much more there was after an old offer', () => {
    const { answers } = run.attacks.find(({ id }) => id === 'old-offer')!;
    assert.equal(newUnits(byHash.get(answers.BYBOOK!.hash!)!), toUnits(ON_SALE));
  });

  test('say in a line what it was', () => {
    const title = (hash: string) => inWords(byHash.get(hash)!).title;
    const trade = (what: string) => run.warranty.trades.find((one) => one.what.startsWith(what))!;
    assert.equal(title(trade('BYBOOK: offered').hash), '10,000 BYBOOK are for sale.');
    assert.equal(title(trade('BYBOOK: bought').hash), '10,000 BYBOOK for 50 XLM.');
    assert.equal(title(trade('BYBOOK: the promise').hash), '40 XLM went back to the buyer.');
    assert.equal(title(trade('SEALED: the promise').hash), '40 XLM went to the seller.');
    assert.equal(title(run.steps[0]!.hash), '100 XLM went into a pot.');
    const refused = receipts.find(({ ok }) => !ok)!;
    assert.deepEqual([title(refused.transaction), refused.moves], ['Refused.', []]);
  });

  test('say why somebody was refused so that a layman understands it, and in the own words of the network', () => {
    const no = receipts.filter(({ ok }) => !ok);
    const words = no.map((receipt) => inWords(receipt).words);
    assert.ok(no.length > 20);
    for (const one of words) {
      assert.match(
        one,
        /In the words of the network: |: that does not show that more can be made\./,
      );
    }
    assert.ok(
      words.includes(
        'The contract said no: a key that signed it does not count for that account. Nothing moved, except the fee. In the words of the network: signer does not belong to account (contract 5).',
      ),
    );
  });

  test('give everybody who is on them a role', () => {
    for (const receipt of receipts.filter(({ contract }) => contract?.kind === 'pot')) {
      const people = [receipt.fee.payer, ...receipt.moves.flatMap(({ to }) => to ?? [])];
      for (const id of people) assert.ok(roleOf(receipt, id), `${receipt.transaction}: ${id}`);
    }
  });
});

suite('a transaction without a contract of ours', () => {
  const ISSUER = Keypair.random().publicKey();
  const units = { asset_type: 'credit_alphanum4', asset_code: 'ROOM', asset_issuer: ISSUER };
  /** What contracts have noted about it. */
  let events: object[] = [];
  /** What we say about a transaction that does this, if Horizon tells it like that. */
  const read = async (...steps: object[]): Promise<Receipt> => {
    const real = globalThis.fetch;
    const known = { hash: 'ab', successful: true, ledger: 7, created_at: '2026-12-26T00:00:00Z' };
    const records = steps.map((step) => ({ id: '1', source_account: ISSUER, ...step }));
    globalThis.fetch = async (url) =>
      Response.json(
        String(url).includes('/operations')
          ? { _embedded: { records } }
          : { ...known, fee_account: ISSUER, fee_charged: '100' },
      );
    const net = {
      network: TESTNET,
      ask: async () => ({ status: 'SUCCESS', events: { contractEventsXdr: [events] } }),
      read: async () => `ROOM:${ISSUER}`,
    };
    try {
      return await readReceipt(net as unknown as Net, 'ab');
    } finally {
      globalThis.fetch = real;
    }
  };

  test('says that units are gone after their issuer took them back', async () => {
    const back = { type: 'clawback', ...units, amount: '5.0000000', from: 'GHOLDER' };
    const { moves } = await read(back);
    const asset = `ROOM:${ISSUER}`;
    assert.deepEqual(moves, [{ amount: '5', asset, from: 'GHOLDER', to: ISSUER }]);
  });

  test('knows what goes into a pool, and what comes out', async () => {
    const parts = [
      { asset: 'native', amount: '3.0000000' },
      { asset: `ROOM:${ISSUER}`, amount: '4.0000000' },
    ];
    const pool = { liquidity_pool_id: 'c0'.repeat(32) };
    const into = await read({ type: 'liquidity_pool_deposit', ...pool, reserves_deposited: parts });
    const out = await read({ type: 'liquidity_pool_withdraw', ...pool, reserves_received: parts });
    assert.deepEqual(
      into.moves.map(({ amount, asset, to }) => [amount, asset, to]),
      [
        ['3', 'XLM', pool.liquidity_pool_id],
        ['4', `ROOM:${ISSUER}`, pool.liquidity_pool_id],
      ],
    );
    assert.ok(out.moves.every(({ from, to }) => from === pool.liquidity_pool_id && to === ISSUER));
    // The issuer has put in units that were not there before.
    assert.equal(newUnits(into), toUnits('4'));
    assert.equal(mayLackMoves(into), false);
  });

  test('does not say that nobody got anything if it cannot know', async () => {
    for (const type of ['account_merge', 'create_claimable_balance', 'claim_claimable_balance']) {
      const receipt = await read({ type });
      assert.deepEqual([receipt.moves, mayLackMoves(receipt)], [[], true], type);
    }
    assert.equal(mayLackMoves(await read({ type: 'set_options' })), false);
  });

  test('does not take a token called XLM for the money of the network', async () => {
    const paid = { type: 'payment', ...units, amount: '1000.0000000', from: ISSUER, to: 'GFOOL' };
    assert.equal(inWords(await read({ ...paid, asset_code: 'XLM' })).title, '1,000 new fake XLM.');
    assert.equal(inWords(await read(paid)).title, '1,000 new ROOM.');
  });

  test('counts everything new, and not only what the first one got', async () => {
    const paid = { type: 'payment', ...units, amount: '1000.0000000', from: ISSUER };
    const other = { ...paid, asset_code: 'DOOR', to: 'GC' };
    const { title } = inWords(await read({ ...paid, to: 'GA' }, { ...paid, to: 'GB' }, other));
    assert.equal(title, '2,000 new ROOM.');
  });

  const call = (contract: string, name: string) => ({
    type: 'invoke_host_function',
    function: 'HostFunctionTypeHostFunctionTypeInvokeContract',
    parameters: [Address.fromString(contract).toScVal(), xdr.ScVal.scvSymbol(name)].map(
      (value) => ({ value: value.toXDR('base64'), type: '' }),
    ),
  });

  test('knows the contract that the network has for a token', async () => {
    const own = new Asset('ROOM', ISSUER).contractId(TESTNET.passphrase);
    const receipt = await read(call(own, 'approve'));
    assert.equal(receipt.token, `ROOM:${ISSUER}`);
    assert.equal(receipt.contract?.kind, 'token');
    assert.equal(mayLackMoves(receipt), false);
    assert.match(inWords(receipt).words, /"approve" of the contract of ROOM, which lets somebody/);
  });

  test('does not believe a contract that only says it is one', async () => {
    const theirs = Asset.native().contractId('another network');
    const receipt = await read(call(theirs, 'claim'));
    assert.deepEqual([receipt.token, receipt.contract?.kind], [undefined, undefined]);
    assert.equal(mayLackMoves(receipt), true);
    assert.equal(inWords(receipt).title, 'A call of a contract that is not ours.');
  });

  test('does not believe what other contracts note in our words', async () => {
    const theirs = Asset.native().contractId('another network');
    const opened = (contract: string) => {
      const token = Address.fromString(contract).toScVal();
      const topics = [xdr.ScVal.scvSymbol('opened'), token, xdr.ScVal.scvU32(5)];
      const contractId = Buffer.from(StrKey.decodeContract(contract)).toString('hex');
      return { contractId, body: { type: 'v0', v0: { topics, data: nativeToScVal({}) } } };
    };
    events = [opened(theirs)];
    assert.equal((await read(call(theirs, 'open'))).pot, undefined);
    // Another contract may ask ours. Then it is ours that notes it.
    events = [opened(theirs), opened(TESTNET.pot!)];
    assert.equal((await read(call(theirs, 'open'))).pot, 5);
    events = [];
  });

  test('does not take a new contract for a call', async () => {
    const { parameters } = call(TESTNET.pot!, 'claim');
    const created = 'HostFunctionTypeHostFunctionTypeCreateContractV2';
    const receipt = await read({ type: 'invoke_host_function', function: created, parameters });
    assert.equal(receipt.contract, undefined);
    assert.equal(inWords(receipt).title, 'A new contract.');
  });
});

suite('the number of a transaction', () => {
  const hash = run.refund;
  test('is found in a link to any explorer', () => {
    assert.equal(parseHash(`https://stellar.expert/explorer/testnet/tx/${hash}?x=1`), hash);
    assert.equal(parseHash(` ${hash.toUpperCase()} `), hash);
  });
  test('is not cut out of something longer', () => {
    assert.throws(() => parseHash(`${hash}0`), /has 64 letters and digits/);
    assert.throws(() => parseHash('28'), /has 64 letters and digits/);
  });
});

/** The same borders as in contracts/warranty/src/test.rs. */
suite('a sale with a warranty', () => {
  const until = 1_800_000_000;
  const bought = { buyer: 'G...', until } as Sale;
  const open = { state: 'open' } as Pot;
  const brokenAt = (at: number) => ({ state: 'broken', broken: { at } }) as Pot;

  test('waits for nobody as long as nobody has bought', () => {
    assert.equal(standOf({ ...bought, buyer: undefined } as Sale, open, until + 1), 'for sale');
  });
  test('belongs to nobody until the last second', () => {
    assert.equal(standOf(bought, open, until - 1), 'waiting');
    assert.equal(standOf(bought, open, until), 'over');
    assert.equal(standOf(bought, open, until + 1), 'over');
  });
  test('goes to the buyer only if the proof came before that second', () => {
    assert.equal(standOf(bought, brokenAt(until - 1), until - 1), 'broken');
    assert.equal(standOf(bought, brokenAt(until - 1), until + 9), 'broken');
    assert.equal(standOf(bought, brokenAt(until), until), 'over');
    assert.equal(standOf(bought, brokenAt(until + 1), until + 1), 'over');
  });
});
