#!/usr/bin/env node
/** The command line. `npm run dudkey` shows what it can do. */

import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { type Asset, Keypair, StrKey } from '@stellar/stellar-sdk';
import { fromUnits, pretty, toUnits } from './amount.ts';
import {
  type Findings,
  find,
  fullWeight,
  inWords,
  siblings,
  supplyOf,
  topHolders,
  workingSigners,
} from './find.ts';
import { type Answer, MAINNET, Net, type Party, TESTNET, own } from './network.ts';
import { type Pot, type Proof, claimPot, readPots, refundPot } from './pot.ts';
import { furnish } from './rooms.ts';
import { canPay, seal } from './seal.ts';
import { issuerOf, parseToken } from './token.ts';

const HELP = `
  npm run dudkey find   CODE:ISSUER   every way in which more of a token can still be made
  npm run dudkey seal   CODE:ISSUER   lock the issuer for good, with money behind it
  npm run dudkey pot    CODE:ISSUER   the pots of a token, and what they promise
  npm run dudkey claim  CODE:ISSUER   take the money, if you can show that a promise is false
  npm run dudkey refund CODE:ISSUER   send back what nobody won in time
  npm run dudkey new                  make a test token to try all this on

find reads mainnet and testnet. Everything else works on testnet only.

Each question can be answered in advance. Put two dashes before the options:
  npm run dudkey -- seal CODE:ISSUER --pot 100 --days 365 --refund-to G...

  --pot XLM            seal: how much to put behind the promise
  --days NUMBER        seal: how long it stays there
  --most AMOUNT        seal: how many units there are, if our count may miss some
  --refund-to ADDRESS  seal: who gets the spare XLM now, and the pot if nobody wins it
  --to ADDRESS         claim: who gets the money
  --spender ADDRESS    look for an allowance of this address, however old
  --yes                seal: do not ask whether you mean it
  --testnet            find: look on testnet even if mainnet has such an issuer
  --json               find: answer in JSON

Keys are asked for and not shown. A script can hand them over in DUDKEY_KEYS.
`;

const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    pot: { type: 'string' },
    days: { type: 'string' },
    most: { type: 'string' },
    'refund-to': { type: 'string' },
    to: { type: 'string' },
    spender: { type: 'string', multiple: true, default: [] },
    yes: { type: 'boolean', default: false },
    testnet: { type: 'boolean', default: false },
    json: { type: 'boolean', default: false },
    help: { type: 'boolean', default: false },
  },
});

const testnet = new Net(TESTNET);
const mainnet = new Net(MAINNET);
const say = (line = '') => console.log(line);
const day = (time: number) => new Date(time * 1000).toISOString().slice(0, 10);

// ---- Commands ----

async function showWays(token: Asset): Promise<void> {
  const net = await homeOf(token);
  const found = await find(net, token, flags.spender.map(address));
  if (flags.json) {
    const plain = (_: string, value: unknown) =>
      typeof value === 'bigint' ? fromUnits(value) : value;
    return say(JSON.stringify({ network: net.network.name, ...found }, plain, 2));
  }
  say(`${token.getCode()} on ${net.network.name}, ledger ${found.ledger.toLocaleString('en')}`);
  say(`${net.link('asset', `${token.getCode()}-${issuerOf(token)}`)}\n`);
  listWays(found);
}

function listWays({ ways, complete, allowancesSince }: Findings): void {
  if (ways.length === 0) say('No way to make more was found.');
  else say(ways.length === 1 ? 'One way to make more:' : `${ways.length} ways to make more:`);
  for (const way of ways) {
    say(`  ${inWords(way)}`);
    if (way.way !== 'sign') continue;
    for (const { key, kind } of way.signers) say(`    ${key}${kind === 'key' ? '' : `, ${kind}`}`);
  }
  if (complete) return;
  say(
    `\nAllowances older than ledger ${allowancesSince.toLocaleString('en')} do not show up here.`,
  );
  say('If you know who may have one, add --spender ADDRESS.');
}

async function sealToken(token: Asset): Promise<void> {
  const issuer = issuerOf(token);
  const code = token.getCode();
  const account = await testnet.account(issuer);
  if (!account) throw new Error('There is no such issuer on testnet. Mainnet has to wait.');
  const spenders = flags.spender.map(address);
  const found = await find(testnet, token, spenders);
  listWays(found);
  if (found.ways.every(({ way }) => way !== 'sign')) throw new Error('It is locked already.');
  const others = await siblings(testnet, token);
  if (others.length > 0) {
    say(`\nThe same issuer made ${others.join(', ')}. This locks them too, but what may still`);
    say('make more of them stays open, and no pot stands behind them.');
  }

  // The key that locks the account lies in a file until it is done. If anything
  // goes wrong on the way, the same command goes on from there.
  const file = new URL(`${code}-${issuer}.key`, KEPT);
  const kept = await readFile(file, 'utf8').catch(() => undefined);
  const fresh = kept ? Keypair.fromSecret(kept.trim()) : Keypair.random();
  const signers = workingSigners(account);
  const resumed = signers.every(({ key }) => key === fresh.publicKey());
  say();
  if (resumed) say('An earlier run was interrupted. This one goes on with the key it left.');
  const keys = resumed ? [] : await keysFor(signers, fullWeight(account));

  const refundTo = await want(
    flags['refund-to'],
    'Who gets the spare XLM now, and the pot if nobody wins it?',
    async (text) => {
      if (address(text) === issuer) throw new Error('That one is about to be locked.');
      if (!(await testnet.account(text))) throw new Error('There is no such account.');
      return text;
    },
  );
  const xlm = await want(
    flags.pot,
    'How much XLM goes behind the promise?',
    async (text) => {
      if (!resumed) await canPay(testnet, issuer, found.ways, toUnits(text));
      return toUnits(text);
    },
    '100',
  );
  const days = await want(flags.days, 'For how many days?', wholeNumber, '365');
  const ends = Math.floor(Date.now() / 1000) + days * 24 * 60 * 60;
  const counted = await supplyOf(testnet, token);
  const most = await howMany(token, found, counted);

  say(`\nThis turns off every key of ${issuer} for good.`);
  say(
    `It promises that there will never be more than ${pretty(most ?? counted)} ${code}. Whoever makes`,
  );
  say(`more all the same takes ${pretty(xlm)} XLM. What nobody won by ${day(ends)} can go back.`);
  say('Nobody can undo this, not even you.\n');
  if (!flags.yes) {
    const answer = await ask(`Type ${code} to go on:`);
    if (answer !== code) throw new Error('Nothing was changed.');
  }

  if (!kept) {
    await mkdir(KEPT, { recursive: true });
    await writeFile(file, `${fresh.secret()}\n`, { mode: 0o600 });
  }
  const line = (what: string, { hash }: Answer) =>
    say(`  ${what.padEnd(48)}${hash ? testnet.link('tx', hash) : ''}`);
  for await (const step of seal(testnet, token, {
    keys,
    fresh,
    refundTo,
    pot: { xlm, ends, ...(most !== undefined && { most }) },
    spenders,
  })) {
    if (step.step === 'swap') line('old keys off, a new one on', step.answer);
    if (step.step === 'clean') {
      step.answers.forEach((answer, at) =>
        line(step.closed[at]?.way === 'offer' ? 'offers cancelled' : 'allowance ended', answer),
      );
    }
    if (step.step === 'pot') {
      line(`${pretty(xlm)} XLM behind "never more than ${pretty(step.most)}"`, step.answer);
    }
    if (step.step === 'lock') {
      line('the last key off', step.answer);
      await unlink(file); // It opens nothing any more.
    }
    if (step.step === 'check') listWays({ ...found, ways: step.ways });
  }
}

/** Asks how many units there are, where the public count may miss some. */
async function howMany(token: Asset, { hasContract, young }: Findings, counted: bigint) {
  const code = token.getCode();
  if (flags.most === undefined) {
    if (young || !hasContract) return undefined;
    say(
      `\nThe public count is ${pretty(counted)} ${code}. It leaves out what a contract owns once`,
    );
    say('nobody has touched it for months. If you promise less than there is, you lose the pot.');
  }
  return want(flags.most, `How many ${code} are there in all?`, (text) => {
    const units = toUnits(text.replaceAll(',', ''));
    if (units < counted) throw new Error(`There are ${pretty(counted)} at least.`);
    return units;
  });
}

/** Asks for keys until they weigh enough. The network refuses more keys than it needs. */
async function keysFor(signers: { key: string; weight: number }[], need: number) {
  const chosen = new Map<number, Keypair>();
  const given = keysFromScript();
  const weigh = () => [...chosen.keys()].reduce((sum, at) => sum + signers[at]!.weight, 0);
  while (weigh() < need) {
    const left = chosen.size > 0 ? ` (${weigh()} of ${need} so far)` : '';
    const key = given ? given.shift() : await askKey(`Secret key of the issuer${left}:`);
    if (!key) throw new Error('These keys are not enough to change the account.');
    const at = signers.findIndex((signer) => signer.key === key.publicKey());
    if (at >= 0) chosen.set(at, key);
    else say('  This key does not count for the issuer.');
  }
  // Heavy ones first, and no more than it takes.
  const heavy = [...chosen].sort(([a], [b]) => signers[b]!.weight - signers[a]!.weight);
  let sum = 0;
  return heavy.filter(([at]) => sum < need && (sum += signers[at]!.weight)).map(([, key]) => key);
}

async function showPots(token: Asset): Promise<void> {
  const pots = await readPots(testnet, token);
  if (pots.length === 0) say(`${token.getCode()} has no pot.`);
  pots.forEach((pot, number) => describe(pot, number, token));
}

function describe(pot: Pot, number: number, token: Asset): void {
  const { funder, issuer, most, xlm, ends, state, broken } = pot;
  say(`Pot ${number}: ${pretty(xlm)} XLM, ${state}`);
  say(`  promises     never more than ${pretty(most)} ${token.getCode()}`);
  say(`  promised by  ${funder === issuer ? 'the issuer itself' : `${funder}, not the issuer`}`);
  if (broken) say(`  taken by     ${broken.finder} on ${day(broken.at)}, proof: ${broken.how}`);
  else if (state === 'refunded') say(`  went back    to ${pot.refundTo}`);
  else say(`  goes back    to ${pot.refundTo}, not before ${day(ends)}`);
}

async function claimPots(token: Asset): Promise<void> {
  const pots = (await readPots(testnet, token)).map((pot, number) => ({ pot, number }));
  const open = pots.filter(({ pot }) => pot.state === 'open');
  for (const { pot, number } of open) describe(pot, number, token);
  if (open.length === 0) throw new Error(`${token.getCode()} has no open pot.`);

  const [key] = keysFromScript() ?? [
    await askKey('\nA key that may still open it, or nothing to try without one:'),
  ];
  const mine = key?.publicKey();
  const { ways } = await find(testnet, token, mine ? [mine] : []);
  const holders = await topHolders(testnet, token);
  const held = holders.reduce((sum, { units }) => sum + units, 0n);
  const to = holders[0]?.holder;
  const signs = ways.some(
    (way) => way.way === 'sign' && way.signers.some((signer) => signer.key === mine),
  );
  const proofFor = ({ most }: Pot): Proof | undefined => {
    if (ways.some(({ way }) => way === 'admin')) return { by: 'admin' };
    if (held > most) return { by: 'holders', holders: holders.map(({ holder }) => holder) };
    if (!to || !mine) return undefined;
    if (signs) return { by: 'issuer', to };
    if (ways.some((way) => way.way === 'allowance' && way.spender === mine)) {
      return { by: 'allowance', spender: mine, to };
    }
    return undefined;
  };

  const winnable = open.flatMap(({ pot, number }) => {
    const proof = proofFor(pot);
    return proof ? [{ pot, number, proof }] : [];
  });
  if (winnable.length === 0) {
    say('\nNothing shows that the promise is false.');
    const offer = ways.find(({ way }) => way === 'offer');
    if (offer) say(`But ${inWords(offer)}. Take some, then try again.`);
    process.exitCode = 1;
    return;
  }
  const finder = await want(flags.to, 'Who gets the money?', address, mine);
  const payer = await passerBy();
  for (const { pot, number, proof } of winnable) {
    const signer: Party[] = [];
    if (proof.by === 'issuer') signer.push({ address: issuerOf(token), keys: [key!] });
    if (proof.by === 'allowance') signer.push(own(key!));
    const answer = await testnet.call(
      payer,
      claimPot(testnet, token, number, finder, proof),
      signer,
    );
    if (!answer.ok) throw new Error(`Pot ${number}: ${answer.said}`);
    say(`Pot ${number}: ${pretty(pot.xlm)} XLM paid to ${finder}, proof: ${proof.by}`);
    say(`  ${testnet.link('tx', answer.hash!)}`);
  }
}

async function refundPots(token: Asset): Promise<void> {
  const now = Date.now() / 1000;
  const pots = (await readPots(testnet, token)).map((pot, number) => ({ pot, number }));
  const due = pots.filter(({ pot }) => pot.state === 'open' && pot.ends <= now);
  if (due.length === 0) throw new Error('No pot has reached its end date.');
  const payer = await passerBy();
  for (const { pot, number } of due) {
    const answer = await testnet.call(payer, refundPot(testnet, token, number));
    if (!answer.ok) throw new Error(`Pot ${number}: ${answer.said}`);
    say(`Pot ${number}: ${pretty(pot.xlm)} XLM back to ${pot.refundTo}`);
    say(`  ${testnet.link('tx', answer.hash!)}`);
  }
}

async function makeToken(): Promise<void> {
  say('Making a test token, with the leftovers that real tokens collect. Half a minute.\n');
  const { token, master, partner } = await furnish(testnet, await passerBy(), 'TRYME');
  const name = `${token.getCode()}:${issuerOf(token)}`;
  say(`${testnet.link('asset', name.replace(':', '-'))}\n`);
  say(`The issuer's key           ${master.secret()}`);
  say(`An old partner's key       ${partner.secret()}`);
  say(`Somebody to send money to  ${partner.publicKey()}\n`);
  say(`npm run dudkey find ${name}`);
  say(`npm run dudkey seal ${name}`);
  say(`npm run dudkey claim ${name}`);
}

// ---- Networks, addresses and keys ----

const KEPT = new URL('../.dudkey/', import.meta.url);

/** Tokens do not say where they live. Mainnet comes first if both have the issuer. */
async function homeOf(token: Asset): Promise<Net> {
  if (flags.testnet) return testnet;
  const [main, test] = await Promise.all(
    [mainnet, testnet].map((net) => net.account(issuerOf(token))),
  );
  return test && !main ? testnet : mainnet;
}

/** A new account with free test XLM, to pay for a transaction that anybody may send. */
async function passerBy(): Promise<Party> {
  const somebody = own(Keypair.random());
  await testnet.fund(somebody.address);
  return somebody;
}

function address(text: string): string {
  if (!StrKey.isValidEd25519PublicKey(text)) throw new Error(`Not an account address: ${text}`);
  return text;
}

function wholeNumber(text: string): number {
  if (!/^[1-9]\d{0,3}$/.test(text)) throw new Error(`Not a number of days: ${text}`);
  return Number(text);
}

function keysFromScript(): Keypair[] | undefined {
  const words = process.env.DUDKEY_KEYS?.split(/[\s,]+/).filter(Boolean);
  return words?.map((word) => Keypair.fromSecret(word));
}

// ---- Questions ----

/** Takes the answer from a flag, or asks until there is one that makes sense. */
async function want<T>(
  flag: string | undefined,
  question: string,
  parse: (text: string) => T | Promise<T>,
  usual?: string,
): Promise<T> {
  if (flag !== undefined) return parse(flag);
  for (;;) {
    const text = (await ask(usual ? `${question} [${usual}]` : question)) || usual || '';
    try {
      return await parse(text);
    } catch (error) {
      say(`  ${(error as Error).message}`);
    }
  }
}

async function ask(question: string): Promise<string> {
  if (!stdin.isTTY) throw new Error(`Nobody is here to answer: ${question}`);
  const lines = createInterface({ input: stdin, output: stdout });
  const answer = await lines.question(`${question} `);
  lines.close();
  return answer.trim();
}

/** Asks for a secret key without showing it. Nothing at all is an answer too. */
async function askKey(question: string): Promise<Keypair | undefined> {
  if (!stdin.isTTY) throw new Error('Nobody is here to type a key. Put it in DUDKEY_KEYS.');
  for (;;) {
    const typed = (await hidden(question)).trim();
    if (!typed) return undefined;
    if (StrKey.isValidEd25519SecretSeed(typed)) return Keypair.fromSecret(typed);
    say('  A secret key starts with S and has 56 letters and digits.');
  }
}

function hidden(question: string): Promise<string> {
  stdout.write(`${question} `);
  stdin.setRawMode(true).setEncoding('utf8').resume();
  return new Promise((done) => {
    let typed = '';
    const hear = (text: string) => {
      for (const letter of text) {
        if (letter === '\u0003') process.exit(130); // Ctrl+C
        if (letter === '\r' || letter === '\n') {
          stdin.off('data', hear).setRawMode(false).pause();
          stdout.write('\n');
          return done(typed);
        }
        typed = letter === '\b' || letter === '\u007f' ? typed.slice(0, -1) : typed + letter;
      }
    };
    stdin.on('data', hear);
  });
}

// ---- Start ----

const COMMANDS: Record<string, (token: Asset) => Promise<void>> = {
  find: showWays,
  seal: sealToken,
  pot: showPots,
  claim: claimPots,
  refund: refundPots,
};

try {
  const [name = 'help', text] = positionals;
  const command = COMMANDS[name];
  if (name === 'new' && !flags.help) await makeToken();
  else if (command && !flags.help) await command(parseToken(text ?? ''));
  else {
    say(HELP);
    if (name !== 'help' && !flags.help) process.exitCode = 1;
  }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
