/**
 * What the command line says before somebody pays or signs, and that it does just that, whatever has
 * happened since. Asks no network.
 */

import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, beforeEach, suite, test } from 'node:test';
import { Keypair, scValToNative, type xdr } from '@stellar/stellar-sdk';
import { toUnits } from '../src/amount.ts';
import { accept } from '../src/commands/ask.ts';
import { testnet } from '../src/commands/nets.ts';
import { writeNotes } from '../src/commands/notes.ts';
import { flags } from '../src/commands/options.ts';
import { backToken, sealToken } from '../src/commands/seal.ts';
import { buySome, stillGood } from '../src/commands/sell.ts';
import type { Findings } from '../src/find.ts';
import { DAY } from '../src/plan.ts';
import { Pretend, SOMEBODY } from './pretend.ts';

beforeEach(() => Object.assign(flags, { yes: false, unsure: false, json: false, testnet: false }));

/** A token that nobody can make more of. */
function locked(): Pretend {
  const room = new Pretend();
  room.signers.set(room.issuer, 0);
  return room;
}

/** The commands know one testnet. For this test it is that room. Returns what they say. */
function moveInto(t: TestContext, room: Pretend): string[] {
  for (const name of ['ask', 'account', 'now', 'ledger', 'read', 'readSince'] as const) {
    t.mock.method(testnet, name, (room[name] as (...given: never[]) => unknown).bind(room));
  }
  const lines: string[] = [];
  t.mock.method(console, 'log', (line: string) => lines.push(line));
  return lines;
}

/** Whoever pays needs an account first. `meanwhile` happens while they make one. */
const thinking = (t: TestContext, meanwhile: () => void) =>
  t.mock.method(testnet, 'fund', async () => meanwhile());

/** Every call to a contract goes through, and lands in here with its name and what it was given. */
function calls(t: TestContext) {
  const all: { name: string; given: unknown[] }[] = [];
  t.mock.method(testnet, 'call', async (_: unknown, { body }: xdr.Operation) => {
    assert.ok(body.type === 'invokeHostFunction');
    const { hostFunction } = body.value;
    assert.ok(hostFunction.type === 'hostFunctionTypeInvokeContract');
    const { functionName, args } = hostFunction.value;
    all.push({ name: String(functionName), given: args.map((one) => scValToNative(one)) });
    return { ok: true, hash: 'ab', said: 'success', value: 0 };
  });
  return all;
}

suite('a look that was not complete', () => {
  const findings = { complete: false, allowancesSince: 5_000 } as Findings;

  test('is not covered by a yes to everything', async () => {
    flags.yes = true;
    await assert.rejects(accept(findings), /before ledger 5,000 may still be alive.*--unsure/s);
  });
  test('is no obstacle for somebody who says that they know', async () => {
    flags.unsure = true;
    await accept(findings);
  });
  test('is no question if it was complete', () => accept({ ...findings, complete: true }));
});

suite('while somebody thinks about a sale', () => {
  const need = { time: 30 * DAY, most: toUnits('1000') };
  /** A locked token with one good pot, and what happens to it in the meantime. */
  const then = async (change: (room: Pretend) => void) => {
    const room = new Pretend();
    room.signers.set(room.issuer, 0);
    room.pots.push({
      funder: SOMEBODY,
      refund_to: SOMEBODY,
      most: toUnits('1000'),
      xlm: toUnits('100'),
      ends: BigInt(room.time + 90 * DAY),
    });
    change(room);
    await room.run(() => stillGood(room.net, room.token, 0, need));
  };

  test('nothing may happen', () => then(() => {}));
  test('somebody can take the pot', async () => {
    const taken = (room: Pretend) => {
      const breach = { by: SOMEBODY, how: ['Issuer'], at: BigInt(room.time) };
      room.pots[0]!.state = ['Broken', breach];
    };
    await assert.rejects(
      then(taken),
      /in the meantime\. Somebody has won the 100 XLM.*Nothing was/,
    );
  });
  test('a key can come back', async () => {
    const back = (room: Pretend) => room.signers.set(SOMEBODY, 1);
    await assert.rejects(then(back), /Somebody can make more now\. Nothing was paid or sold/);
  });
  test('the time can run out', async () => {
    const late = (room: Pretend) => (room.time += 61 * DAY);
    await assert.rejects(then(late), /in the meantime.*Nothing was paid or sold/);
  });
});

suite('a lock that was interrupted', () => {
  /** Starts it again. There is a plan from the first time, and it may still be there afterwards. */
  const goOn = async (t: TestContext, room: Pretend) => {
    const kept = new URL('../.dudkey/', import.meta.url);
    const plan = new URL(`testnet-ROOM-${room.issuer}.plan.json`, kept);
    await mkdir(kept, { recursive: true });
    const fresh = Keypair.random().secret();
    await writeFile(plan, JSON.stringify({ fresh, spenders: [], done: [] }));
    t.after(() => rm(plan, { force: true }));
    const lines = moveInto(t, room);
    const error = await room.run(() => sealToken(room.token)).catch((error: Error) => error);
    return { said: lines.join('\n'), error: error?.message, isKept: existsSync(plan) };
  };

  test('is done if nothing is open any more', async (t) => {
    const { said, error, isKept } = await goOn(t, locked());
    assert.match(said, /had finished the lock\. There is nothing left to do/);
    assert.deepEqual([error, isKept], [undefined, false]);
  });

  test('is not called done while more can be made', async (t) => {
    const room = locked();
    room.offers.set('7', '500');
    const { said, error, isKept } = await goOn(t, room);
    assert.match(said, /an open offer makes 500 more/);
    assert.doesNotMatch(said, /finished|nothing left/);
    assert.match(error!, /locked already, and cannot close that/);
    assert.equal(isKept, true);
  });
});

suite('money of somebody else', () => {
  const back = async (t: TestContext, then: string) => {
    const room = locked();
    flags.yes = true;
    const lines = moveInto(t, room);
    const all = calls(t);
    thinking(t, () => (room.supply = then));
    const error = await room.run(() => backToken(room.token)).catch((error: Error) => error);
    assert.match(lines.join('\n'), /there will never be more than 1,000 ROOM\./);
    return { error: error?.message, all };
  };

  test('goes behind the number that they have read, also if some are gone by then', async (t) => {
    const { all } = await back(t, '900');
    assert.deepEqual(
      all.map(({ name, given }) => [name, given[3]]),
      [['open', toUnits('1000')]],
    );
  });

  test('stays with them if there are more by then', async (t) => {
    const { error, all } = await back(t, '1100');
    assert.match(error!, /There are 1,100 already, more than the promised 1,000/);
    assert.deepEqual(all, []);
  });
});

test('a buyer hears how long the warranty is, and no day that is too early', async (t) => {
  const room = locked();
  room.pots.push({
    funder: room.issuer,
    refund_to: SOMEBODY,
    most: toUnits('1000'),
    xlm: toUnits('100'),
    ends: BigInt(room.time + 90 * DAY),
  });
  flags.yes = true;
  const lines = moveInto(t, room);
  const all = calls(t);
  // They take an hour to decide.
  thinking(t, () => (room.time += 3600));
  const [price, kept, units] = [toUnits('20'), toUnits('10'), toUnits('5')];
  const terms = { price, kept, units, time: BigInt(1.5 * DAY) };
  const sale = { seller: SOMEBODY, token: 'its contract', pot: 0, until: 0n, terms };
  const answers: Record<string, unknown> = { sale, name: `ROOM:${room.issuer}` };
  t.mock.method(testnet, 'read', async (...asked: Parameters<Pretend['read']>) =>
    asked[1] in answers ? answers[asked[1]] : room.read(...asked),
  );
  await room.run(() => buySome(0));
  const said = lines.join('\n');
  assert.match(said, /10 XLM of that stay with a contract for 1 day 12 hours from then on\./);
  assert.doesNotMatch(said, /contract until/);
  assert.deepEqual(
    all.map(({ name }) => name),
    ['buy'],
  );
});

suite('notes for a list', () => {
  /** Asks for them. The list says that its token is on `network`. */
  const notes = async (t: TestContext, network?: string) => {
    const room = locked();
    const lines = moveInto(t, room);
    t.mock.method(console, 'error', () => {});
    const folder = await mkdtemp(join(tmpdir(), 'dudkey-'));
    t.after(() => rm(folder, { recursive: true }));
    const file = join(folder, 'list.json');
    const assets = [{ code: 'ROOM', issuer: room.issuer }];
    await writeFile(file, JSON.stringify({ name: 'Rooms', version: '1', network, assets }));
    flags.json = true;
    await room.run(() => writeNotes(file));
    return JSON.parse(lines.join('')).assets[0].comment;
  };

  test('are from the network that it is about', async (t) => {
    const none = /^We found no way to make more\. Dudkey, /;
    assert.match(await notes(t, 'testnet'), none);
    // Some lists do not say it, and some use a name that we do not know.
    flags.testnet = true;
    assert.match(await notes(t), none);
    assert.match(await notes(t, 'Test SDF Network ; September 2015'), none);
  });

  test('are never from another one', async (t) => {
    await assert.rejects(notes(t, 'futurenet'), /says "futurenet" for its network/);
    flags.testnet = true;
    for (const name of ['public', 'mainnet']) {
      await assert.rejects(notes(t, name), /about mainnet, so notes from testnet would be wrong/);
    }
  });
});
