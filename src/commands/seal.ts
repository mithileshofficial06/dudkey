/** seal and back: they put money behind a token. The first one locks it before that. */

import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { type Asset, Keypair } from '@stellar/stellar-sdk';
import { fromUnits, pretty, toUnits } from '../amount.ts';
import { called } from '../census.ts';
import { type Findings, find, fullWeight, siblings, supplyOf, workingSigners } from '../find.ts';
import { lootOf } from '../market.ts';
import type { Answer } from '../network.ts';
import { type Done, type Plan, endOf, optionsOf } from '../plan.ts';
import {
  type Leftover,
  canPay,
  canReceive,
  fillPot,
  isSwapped,
  ownsNothing,
  seal,
} from '../seal.ts';
import { issuerOf, parseAddress } from '../token.ts';
import { accept, address, keysFor, sure, want, whoPays, wholeNumber } from './ask.ts';
import { testnet } from './nets.ts';
import { flags } from './options.ts';
import { listWays, minute, say, warnOfLoot } from './say.ts';

export async function sealToken(token: Asset): Promise<void> {
  const issuer = issuerOf(token);
  const code = token.getCode();
  const account = await testnet.account(issuer);
  if (!account) throw new Error('There is no such issuer on testnet. Mainnet has to wait.');
  const file = fileFor(token, 'plan');
  const before = await readPlan(file);
  const spenders = [...new Set([...(before?.spenders ?? []), ...flags.spender.map(parseAddress)])];
  const found = await find(testnet, token, spenders);
  listWays(found);
  if (found.ways.every(({ way }) => way !== 'sign')) {
    if (found.ways.length > 0) {
      throw new Error('\nIts issuer is locked already, and cannot close that any more.');
    }
    if (!before) throw new Error('It is locked already. Anybody can put money on it with "back".');
    // The last transaction of an earlier run worked, and only its answer got lost.
    await unlink(file);
    return say('\nThe earlier run had finished the lock. There is nothing left to do.');
  }

  // The new key lies in a file until the lock is done. If anything goes wrong on the way,
  // the same command goes on from there, with the same terms.
  const fresh = before?.fresh ?? Keypair.random().secret();
  const signers = workingSigners(account);
  const resumed = isSwapped(signers, Keypair.fromSecret(fresh).publicKey());
  const agreed = resumed ? before : undefined;
  say();
  const done: Done[] = agreed?.done ?? [];
  if (!resumed) await ownsNothing(testnet, issuer);
  else {
    say('An earlier run was interrupted. This one goes on with the key it left.');
    for (const step of done) show(step);
  }
  const [others, counted, loot, { time }] = await Promise.all([
    siblings(testnet, token),
    supplyOf(testnet, token),
    lootOf(testnet, token),
    testnet.now(),
  ]);
  const keys = resumed ? [] : await keysFor(signers, fullWeight(account));

  const refundTo = await want(
    flags['refund-to'] ?? agreed?.refundTo,
    'Who gets the spare XLM now, and the pot if nobody wins it?',
    async (text) => {
      await canReceive(testnet, issuer, address(text));
      return text;
    },
  );
  warnOfLoot(loot);
  const xlm = await want(
    flags.pot ?? (agreed && fromUnits(BigInt(agreed.xlm))),
    'How much XLM goes behind the promise?',
    async (text) => {
      if (!resumed) await canPay(testnet, issuer, found.ways, toUnits(text));
      return toUnits(text);
    },
    '100',
  );
  const days = await want(
    flags.days ?? agreed?.days.toString(),
    'For how many days?',
    wholeNumber,
    '365',
  );
  const most = await howMany(token, found, counted, agreed?.most);
  const plan: Plan = {
    fresh,
    refundTo,
    xlm: String(xlm),
    days,
    ends: endOf(days, time, agreed),
    ...(most !== undefined && { most: String(most) }),
    spenders,
  };

  const promised = pretty(most ?? counted);
  say('\nThis is what you sign:\n');
  const term = (name: string, ...lines: string[]) =>
    lines.forEach((line, at) => say(`  ${(at === 0 ? name : '').padEnd(13)}${line}`));
  term('network', 'testnet. This money is worth nothing');
  term('token', code, `made by ${issuer}`);
  term('turned off', `every key of that issuer, for good`);
  if (others.length > 0) {
    term(
      'also locked',
      `${others.length} more of the same issuer: ${others.join(', ')}.`,
      'What may still make more of them stays open, and no pot stands behind them',
    );
  }
  if (found.approves) {
    term(
      'holders',
      `nobody can hold ${called(token)} before its issuer has said yes. After the lock nobody can`,
      'say it any more, so there will never be a new holder',
    );
  }
  term(
    'the promise',
    `never more than ${promised} ${called(token)}. We count ${pretty(counted)} now`,
    ...(most === undefined ? ['What is sold until the old keys are off is added to that'] : []),
  );
  term('the pot', `${pretty(xlm)} XLM, paid by the issuer, for whoever makes one more`);
  term('goes back', `not before ${minute(plan.ends)}, to ${refundTo}`);
  term('fees', 'about 0.15 XLM. All other XLM of the issuer goes to that account at once');
  if (!found.complete) {
    term(
      'not checked',
      `allowances older than ledger ${found.allowancesSince.toLocaleString('en')}. If one is`,
      'alive, whoever has it can make more after the lock, and take the pot',
    );
  }
  term('if it stops', 'run the same command again. The key to finish it lies in', nameOf(file));
  say('\nNobody can undo this, not even you.\n');
  if (!resumed) await accept(found);
  await sure(code);

  // One line for each transaction, on the screen and in the file.
  const write = async (what: string, { hash }: Answer) => {
    done.push({ what, transaction: hash });
    show(done.at(-1)!);
    await keep(file, { ...plan, done }, true);
  };
  // The new key has to be safe before anybody signs. After an interruption it is, and then
  // other terms are written down only once the seal has accepted them.
  if (!resumed) await keep(file, plan, before !== undefined);
  for await (const step of seal(testnet, token, { ...optionsOf(plan), keys })) {
    if (step.step === 'swap') await write('old keys off, a new one on', step.answer);
    if (step.step === 'clean') {
      if (resumed) await keep(file, { ...plan, done }, true);
      for (const [at, answer] of step.answers.entries()) {
        await write(CLEANED[step.closed[at]!.way], answer);
      }
    }
    if (step.step === 'pot') {
      await write(`${pretty(xlm)} XLM behind "never more than ${pretty(step.most)}"`, step.answer);
    }
    if (step.step === 'lock') {
      await write('the last key off', step.answer);
      // The new key opens nothing any more. What was done stays known.
      await keep(fileFor(token, 'receipt'), { token: `${code}:${issuer}`, done }, true);
      await unlink(file);
      say(`\nThe issuer is locked. What was done is written down in`);
      say(`${nameOf(fileFor(token, 'receipt'))}\n`);
    }
    if (step.step === 'check') listWays(step.findings);
  }
}

/** What the new key has ended. */
const CLEANED: Record<Leftover['way'], string> = {
  sign: 'keys off that somebody had just added',
  allowance: 'allowance ended',
  offer: 'offers cancelled',
};

const show = ({ what, transaction }: Done) =>
  say(`  ${what.padEnd(48)}${transaction ? testnet.link('tx', transaction) : ''}`);

/** Money of somebody who is not the issuer, on a token that is locked already. */
export async function backToken(token: Asset): Promise<void> {
  const code = called(token);
  const spenders = flags.spender.map(parseAddress);
  const [found, counted, loot, { time }] = await Promise.all([
    find(testnet, token, spenders),
    supplyOf(testnet, token),
    lootOf(testnet, token),
    testnet.now(),
  ]);
  listWays(found);
  if (found.ways.length > 0) throw new Error('\nWhoever can use that would take your money.');
  if (counted === 0n) throw new Error(`\nNobody has any ${code} on testnet.`);

  say();
  const payer = await whoPays('Secret key of the account that pays');
  const refundTo = await want(
    flags['refund-to'],
    'Who gets it back if nobody wins it?',
    async (text) => {
      await canReceive(testnet, issuerOf(token), address(text));
      return text;
    },
    payer.address,
  );
  warnOfLoot(loot);
  const xlm = await want(flags.pot, 'How much XLM?', toUnits, '100');
  const days = await want(flags.days, 'For how many days?', wholeNumber, '365');
  // What stands on the screen is what the pot will say. If there are more by then, it is not opened.
  const most = (await howMany(token, found, counted)) ?? counted;
  const ends = endOf(days, time);

  say(`\nYou put ${pretty(xlm)} XLM of ${payer.address}`);
  say(`on this: there will never be more than ${pretty(most)} ${code}.`);
  say(`Whoever makes one more takes it all. If nobody has by ${minute(ends)},`);
  say(`it can go back to ${refundTo}.\n`);
  if (!found.complete) say('If an old allowance is still alive, you lose the money.\n');
  await accept(found);
  await sure(code);
  const terms = { funder: payer.address, refundTo, xlm, ends, most };
  const { answer } = await fillPot(testnet, token, payer, terms, found.hasContract);
  say(`${pretty(xlm)} XLM in the pot: ${testnet.link('tx', answer.hash!)}`);
}

/** Asks how many units there are, where the public count may miss some. */
async function howMany(
  token: Asset,
  { hasContract, young }: Findings,
  counted: bigint,
  before?: string,
) {
  const code = called(token);
  const known = flags.most ?? (before && fromUnits(BigInt(before)));
  if (known === undefined) {
    if (young || !hasContract) return undefined;
    say(
      `\nThe public count is ${pretty(counted)} ${code}. It leaves out what a contract owns once`,
    );
    say('nobody has touched it for months. If you promise less than there is, you lose the pot.');
  }
  return want(known, `How many ${code} are there in all?`, (text) => {
    const units = toUnits(text.replaceAll(',', ''));
    if (units < counted) throw new Error(`There are ${pretty(counted)} at least.`);
    return units;
  });
}

// ---- What this computer keeps ----

/** Never committed. Holds the new keys of seals that are not finished. */
const KEPT = new URL('../../.dudkey/', import.meta.url);

const fileFor = (token: Asset, kind: 'plan' | 'receipt') =>
  new URL(`testnet-${token.getCode()}-${issuerOf(token)}.${kind}.json`, KEPT);
const nameOf = (file: URL) => fileURLToPath(file);

/** The plan of an earlier run. Nothing if there was none, and an error if it cannot be read. */
async function readPlan(file: URL): Promise<Plan | undefined> {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw new Error(`${nameOf(file)} is there, but cannot be read. It may hold a key`, {
      cause: error,
    });
  }
}

/** Writes a file that only the owner can read. `again` allows for one that is there. */
async function keep(file: URL, content: object, again: boolean): Promise<void> {
  await mkdir(KEPT, { recursive: true });
  const text = `${JSON.stringify(content, undefined, 2)}\n`;
  try {
    await writeFile(file, text, { mode: 0o600, flag: again ? 'w' : 'wx' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    throw new Error('Another run has just started to seal this token. Nothing was changed.');
  }
}
