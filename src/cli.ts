#!/usr/bin/env node
/** The command line. `npm run dudkey` shows what it can do. */

import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { stdin } from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { type Asset, Keypair, StrKey } from '@stellar/stellar-sdk';
import census from '../data/mainnet-census.json' with { type: 'json' };
import { fromUnits, pretty, toUnits } from './amount.ts';
import { type Census, promiseInWords } from './census.ts';
import {
  type Findings,
  find,
  fullWeight,
  inWords,
  siblings,
  supplyOf,
  wordWeight,
  workingSigners,
} from './find.ts';
import { type Answer, MAINNET, Net, type Party, TESTNET, own } from './network.ts';
import { DAY, type Done, type Plan, endOf, optionsOf } from './plan.ts';
import { type Pot, claimPot, readPots, refundPot, stands, vouches } from './pot.ts';
import { investigate } from './proof.ts';
import { type Report, homeOf, inspect, toJson } from './report.ts';
import { furnish } from './rooms.ts';
import { canPay, canReceive, fillPot, ownsNothing, seal } from './seal.ts';
import { ask, askKey } from './terminal.ts';
import { issuerOf, parseAddress, parseToken } from './token.ts';
import {
  type Sale,
  buyUnits,
  offerUnits,
  potFor,
  readSale,
  settleSale,
  whyNot,
  withdrawUnits,
} from './warranty.ts';

const HELP = `
  npm run dudkey find   CODE:ISSUER   who can still make more of a token
  npm run dudkey seal   CODE:ISSUER   lock the issuer for good, with money behind it
  npm run dudkey back   CODE:ISSUER   put your own money on a token that is locked already
  npm run dudkey pot    CODE:ISSUER   the pots of a token, and what they promise
  npm run dudkey claim  CODE:ISSUER   take the money, if you can show that a promise is false
  npm run dudkey refund CODE:ISSUER   send back what nobody won in time
  npm run dudkey sell   CODE:ISSUER   sell some of a locked token with a warranty
  npm run dudkey buy    NUMBER        buy what somebody sells under that number
  npm run dudkey settle NUMBER        after a sale: pay out what stayed back. Before it: take
                                      back what nobody has bought
  npm run dudkey new                  make a test token to try all this on

find reads mainnet and testnet. Everything else works on testnet only.

Each question can be answered in advance. Put two dashes before the options:
  npm run dudkey -- seal CODE:ISSUER --pot 100 --days 365 --refund-to G...

  --pot XLM            seal, back: how much to put behind the promise
  --days NUMBER        seal, back: how long it stays there. sell: how long the warranty is
  --most AMOUNT        seal, back, buy: how many there are, if our count may miss some
  --refund-to ADDRESS  seal, back: who gets the pot if nobody wins it. After a seal this
                       account also gets the spare XLM of the issuer, at once
  --to ADDRESS         claim: who gets the money
  --amount AMOUNT      sell: how much of the token
  --price XLM          sell: for all of it
  --keep XLM           sell: the part of the price that stays back until the warranty is over
  --spender ADDRESS    look for an allowance of this address, however old
  --yes                take the usual answers, and do not ask whether you mean it
  --mainnet, --testnet find: look there, instead of where the token is known
  --json               find: answer in JSON, with the supply and the pots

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
    amount: { type: 'string' },
    price: { type: 'string' },
    keep: { type: 'string' },
    spender: { type: 'string', multiple: true, default: [] },
    yes: { type: 'boolean', default: false },
    mainnet: { type: 'boolean', default: false },
    testnet: { type: 'boolean', default: false },
    json: { type: 'boolean', default: false },
    help: { type: 'boolean', default: false },
  },
});

const testnet = new Net(TESTNET);
const mainnet = new Net({ ...MAINNET, census: census as Census });
const say = (line = '') => console.log(line);
const day = (time: number) => new Date(time * 1000).toISOString().slice(0, 10);
const minute = (time: number) =>
  `${new Date(time * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC`;

// ---- Commands ----

async function showWays(token: Asset): Promise<void> {
  if (flags.mainnet && flags.testnet) throw new Error('A token is on one network, not on two.');
  const net = flags.mainnet
    ? mainnet
    : flags.testnet
      ? testnet
      : await homeOf(token, mainnet, testnet);
  const report = await inspect(net, token, flags.spender.map(parseAddress));
  if (flags.json) return say(toJson(report));
  const { ledger, time, supply, promised } = report;
  const code = token.getCode();
  say(`${code} on ${net.network.name}, ledger ${ledger.toLocaleString('en')}, ${minute(time)}`);
  say(`${net.link('asset', `${code}-${issuerOf(token)}`)}\n`);
  say(`There are ${pretty(supply)} ${code}.`);
  if (promised) say(promiseInWords(promised));
  say();
  listWays(report);
  if (net.network.pot) sayMoney(report);
}

function listWays({ ways, complete, allowancesSince }: Findings): void {
  if (ways.length === 0) say(`No way to make more was found${complete ? '' : ' so far'}.`);
  else say(ways.length === 1 ? 'One way to make more:' : `${ways.length} ways to make more:`);
  for (const way of ways) {
    say(`  ${inWords(way)}`);
    if (way.way !== 'sign') continue;
    for (const { key, kind, weight } of way.signers) {
      say(`    ${key}, weight ${weight}${kind === 'key' ? '' : `, ${kind}`}`);
    }
  }
  if (complete) return;
  say(
    `\nAllowances older than ledger ${allowancesSince.toLocaleString('en')} do not show up here,`,
  );
  say('so one may still be alive. If you know who may have one, add --spender ADDRESS.');
}

/** The money that counts now, and what happened to such money before. */
function sayMoney({ backing, breaches, pots, ways }: Report): void {
  const { issuer, others, until } = backing;
  say();
  if (issuer > 0n) say(`Its issuer has ${pretty(issuer)} XLM on it that nobody can make more.`);
  if (others > 0n) say(`Others have ${pretty(others)} XLM on it that nobody can make more.`);
  if (until) say(`All of that stays until ${day(until)}. The first who can make one takes it.`);
  else if (ways.length === 0) say('Nobody has money on it.');
  if (breaches > 0) say(`Somebody has shown ${times(breaches)} that the issuer was wrong.`);
  if (pots.length > 0) say('All pots of the token: npm run dudkey pot CODE:ISSUER');
}

const times = (number: number) => (number === 1 ? 'once' : `${number} times`);

async function sealToken(token: Asset): Promise<void> {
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
    if (!before) throw new Error('It is locked already. Anybody can put money on it with "back".');
    // The last transaction of an earlier run worked, and only its answer got lost.
    await unlink(file);
    return say('\nThe earlier run had finished the lock. There is nothing left to do.');
  }

  // The new key lies in a file until the lock is done. If anything goes wrong on the way,
  // the same command goes on from there, with the same terms.
  const fresh = before?.fresh ?? Keypair.random().secret();
  const signers = workingSigners(account);
  const resumed = signers.every(({ key }) => key === Keypair.fromSecret(fresh).publicKey());
  const agreed = resumed ? before : undefined;
  say();
  const done: Done[] = agreed?.done ?? [];
  if (!resumed) await ownsNothing(testnet, issuer);
  else {
    say('An earlier run was interrupted. This one goes on with the key it left.');
    for (const step of done) show(step);
  }
  const [others, counted, { time }] = await Promise.all([
    siblings(testnet, token),
    supplyOf(testnet, token),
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
      `nobody can hold ${code} before its issuer has said yes. After the lock nobody can`,
      'say it any more, so there will never be a new holder',
    );
  }
  term(
    'the promise',
    `never more than ${promised} ${code}. We count ${pretty(counted)} now`,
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
        const offers = step.closed[at]?.way === 'offer';
        await write(offers ? 'offers cancelled' : 'allowance ended', answer);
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

const show = ({ what, transaction }: Done) =>
  say(`  ${what.padEnd(48)}${transaction ? testnet.link('tx', transaction) : ''}`);

/** Money of somebody who is not the issuer, on a token that is locked already. */
async function backToken(token: Asset): Promise<void> {
  const code = token.getCode();
  const spenders = flags.spender.map(parseAddress);
  const [found, counted, { time }] = await Promise.all([
    find(testnet, token, spenders),
    supplyOf(testnet, token),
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
  const xlm = await want(flags.pot, 'How much XLM?', toUnits, '100');
  const days = await want(flags.days, 'For how many days?', wholeNumber, '365');
  const most = await howMany(token, found, counted);
  const ends = endOf(days, time);

  say(`\nYou put ${pretty(xlm)} XLM of ${payer.address}`);
  say(`on this: there will never be more than ${pretty(most ?? counted)} ${code}.`);
  say(`Whoever makes one more takes it all. If nobody has by ${minute(ends)},`);
  say(`it can go back to ${refundTo}.\n`);
  if (!found.complete) say('An old allowance may still be alive. Then you lose the money.\n');
  await sure(code);
  const terms = { funder: payer.address, refundTo, xlm, ends, ...(most !== undefined && { most }) };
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
  const code = token.getCode();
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

async function sure(code: string): Promise<void> {
  if (flags.yes) return;
  const answer = await ask(`Type ${code} to go on:`);
  if (answer !== code) throw new Error('Nothing was changed.');
}

/** Asks for keys until they weigh enough. The network refuses more keys than it needs. */
async function keysFor(
  signers: { key: string; weight: number }[],
  need: number,
  given = keysFromScript(),
) {
  const chosen = new Map<number, Keypair>();
  const weigh = () => [...chosen.keys()].reduce((sum, at) => sum + signers[at]!.weight, 0);
  while (weigh() < need) {
    const left = chosen.size > 0 ? ` (${weigh()} of ${need} so far)` : '';
    // A script has given all it has. Nobody is there to ask for more.
    const nobody = given && !stdin.isTTY;
    const key =
      given?.shift() ?? (nobody ? undefined : await askKey(`Secret key of the issuer${left}:`));
    if (!key) throw new Error(`These keys weigh ${weigh()}, and the issuer needs ${need}.`);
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
  const [pots, supply, { time }] = await Promise.all([
    readPots(testnet, token),
    supplyOf(testnet, token),
    testnet.now(),
  ]);
  if (pots.length === 0) say(`${token.getCode()} has no pot.`);
  pots.forEach((pot, number) => describe(pot, number, token, supply, time));
}

function describe(pot: Pot, number: number, token: Asset, supply: bigint, now: number): void {
  const { funder, issuer, most, xlm, ends, state, refundTo, broken } = pot;
  const code = token.getCode();
  const word = state !== 'open' ? state : stands(pot, now) ? 'stands' : 'can go back';
  say(`Pot ${number}: ${pretty(xlm)} XLM, ${word}`);
  say(`  promises     never more than ${pretty(most)} ${code}`);
  say(`  promised by  ${funder === issuer ? 'the issuer itself' : `${funder}, not the issuer`}`);
  if (broken) say(`  taken by     ${broken.finder} on ${day(broken.at)}, proof: ${broken.how}`);
  else if (state === 'refunded') say(`  went back    to ${refundTo}`);
  else {
    say(`  goes back    to ${refundTo}, not before ${minute(ends)}`);
    if (!stands(pot, now)) say('  until then   whoever makes one more can still take it');
    else if (!vouches(pot, supply, now)) say(`  but          there are ${pretty(supply)} already`);
  }
}

async function claimPots(token: Asset): Promise<void> {
  const [all, supply, { time }] = await Promise.all([
    readPots(testnet, token),
    supplyOf(testnet, token),
    testnet.now(),
  ]);
  const open = all.flatMap((pot, number) => (pot.state === 'open' ? [{ pot, number }] : []));
  for (const { pot, number } of open) describe(pot, number, token, supply, time);
  if (open.length === 0) throw new Error(`${token.getCode()} has no open pot.`);

  const given = keysFromScript();
  const first = given ? undefined : await askKey('\nA key that may still open it, or nothing:');
  const keys = given ?? (first ? [first] : []);
  const addresses = keys.map((key) => key.publicKey());
  const { ways, against } = await investigate(testnet, token, addresses);
  const payer = await passerBy();
  let finder: string | undefined;
  let signers: Keypair[] | undefined;
  let won = 0;
  say();
  for (const { pot, number } of open) {
    const found = await against(pot);
    if ('why' in found) {
      say(`Pot ${number}: ${found.why}.`);
      continue;
    }
    const { proof } = found;
    const signer: Party[] = [];
    if (proof.by === 'issuer') {
      // One key can be enough to look, and too light to sign.
      signers ??= await issuerKeys(token, keys);
      signer.push({ address: issuerOf(token), keys: signers });
    }
    if (proof.by === 'allowance') {
      signer.push(own(keys.find((key) => key.publicKey() === proof.spender)!));
    }
    // Never the issuer by itself: others may have its key too.
    const usual = proof.by === 'allowance' ? proof.spender : undefined;
    finder ??= await want(flags.to, 'Who gets the money?', existing, usual);
    const claim = claimPot(testnet, token, number, finder, proof);
    const answer = await testnet.call(payer, claim, signer);
    if (!answer.ok) throw new Error(`Pot ${number}: ${answer.said}`);
    won++;
    say(`Pot ${number}: ${pretty(pot.xlm)} XLM paid to ${finder}, proof: ${proof.by}`);
    say(`  ${testnet.link('tx', answer.hash!)}`);
  }
  if (won > 0) return;
  const offer = ways.find(({ way }) => way === 'offer');
  if (offer) say(`But ${inWords(offer)}. Take some, then try again.`);
  process.exitCode = 1;
}

/** Keys that together have a say for the issuer. Asks for more if those at hand are too light. */
async function issuerKeys(token: Asset, keys: Keypair[]) {
  const account = (await testnet.account(issuerOf(token)))!;
  return keysFor(workingSigners(account), wordWeight(account), [...keys]);
}

async function refundPots(token: Asset): Promise<void> {
  const [pots, { time }] = await Promise.all([readPots(testnet, token), testnet.now()]);
  const due = pots.flatMap((pot, number) =>
    pot.state === 'open' && !stands(pot, time) ? [{ pot, number }] : [],
  );
  if (due.length === 0) throw new Error('No pot has reached its end date.');
  const payer = await passerBy();
  for (const { pot, number } of due) {
    const answer = await testnet.call(payer, refundPot(testnet, token, number));
    if (!answer.ok) throw new Error(`Pot ${number}: ${answer.said}`);
    say(`Pot ${number}: ${pretty(pot.xlm)} XLM back to ${pot.refundTo}`);
    say(`  ${testnet.link('tx', answer.hash!)}`);
  }
}

/** Sells some of a locked token. A part of the price stays back, in case it is not locked. */
async function sellSome(token: Asset): Promise<void> {
  const code = token.getCode();
  const report = await inspect(testnet, token, flags.spender.map(parseAddress));
  const { ways, pots, supply, time } = report;
  listWays(report);
  if (ways.length > 0) throw new Error('\nWhoever can use that would take what stays back.');

  say();
  const seller = await somebody('Secret key of the account that sells:');
  const units = await want(flags.amount, `How many ${code} do you sell?`, something);
  const price = await want(flags.price, 'For how much XLM in all?', something);
  const kept = await want(
    flags.keep,
    'How much of that stays back until the warranty is over?',
    (text) => {
      if (something(text) > price) throw new Error('That is more than the price.');
      return toUnits(text);
    },
    fromUnits(price),
  );
  const days = await want(flags.days, 'For how many days?', wholeNumber, '30');
  const pot = potFor(pots, supply, time, days * DAY);
  if (pot === undefined) {
    throw new Error(`No pot of ${code} stays for so long. With "back" anybody can open one.`);
  }

  say(`\nYou sell ${pretty(units)} ${code} for ${pretty(price)} XLM. The buyer gets them at once.`);
  say(`${pretty(kept)} XLM of the price stay with a contract for ${days} days from then on.`);
  say(`If somebody shows in that time that more ${code} can be made, the buyer gets them back.`);
  say(`If nobody does, they are yours. The proof has to be made at pot ${pot}, which ends on`);
  say(`${day(pots[pot]!.ends)}. So nobody can buy after ${day(pots[pot]!.ends - days * DAY)}.\n`);
  await sure(code);
  const terms = { units, price, kept, time: days * DAY };
  const offer = offerUnits(testnet, token, { seller: seller.address, pot, ...terms });
  const { value, hash } = must(await testnet.call(seller, offer));
  say(`Sale ${value}: ${testnet.link('tx', hash!)}\n`);
  say(`To buy it                            npm run dudkey buy ${value}`);
  say(`To take it back, while nobody has    npm run dudkey settle ${value}`);
}

/** Pays for what somebody sells, once we have looked at the token and at the pot behind it. */
async function buySome(number: number): Promise<void> {
  const { sale, token } = await saleWith(number);
  if (sale.buyer) throw new Error('Somebody has bought it already.');
  const code = token.getCode();
  const report = await inspect(testnet, token, flags.spender.map(parseAddress));
  const { ways, pots, supply, time } = report;
  const pot = pots[sale.pot]!;
  say(`${code}:${issuerOf(token)}\n`);
  listWays(report);
  if (ways.length > 0) throw new Error('\nMore of it can still be made. Nothing was paid.');
  say();
  describe(pot, sale.pot, token, supply, time);
  const most = flags.most ? toUnits(flags.most.replaceAll(',', '')) : supply;
  if (pot.most > most) {
    const why = `It allows for ${pretty(pot.most)} ${code}, and we count ${pretty(supply)}`;
    throw new Error(`\n${why}. If you know why, add --most ${fromUnits(pot.most)}`);
  }

  say();
  const buyer = await whoPays('Secret key of the account that buys');
  say(`You pay ${pretty(sale.price)} XLM and get ${pretty(sale.units)} ${code} at once.`);
  say(`${pretty(sale.kept)} XLM of that stay with a contract until ${minute(time + sale.time)}.`);
  say(`If somebody shows before then that more ${code} can be made, you get them back.`);
  say('If nobody does, they go to the seller.\n');
  await sure(code);
  const buy = buyUnits(testnet, number, buyer.address, most);
  say(`Bought: ${testnet.link('tx', must(await testnet.call(buyer, buy)).hash!)}\n`);
  say(`To pay out what stayed back  npm run dudkey settle ${number}`);
}

/** Ends a sale: with the money for whoever it belongs to, or before that with the units. */
async function settle(number: number): Promise<void> {
  const { sale, token } = await saleWith(number);
  const { seller, buyer, units, kept, until } = sale;
  if (!buyer) {
    say(`Nobody has bought these ${pretty(units)} ${token.getCode()}.`);
    const owner = await somebody('Secret key of the seller, who can take them back:');
    if (owner.address !== seller) throw new Error(`They belong to ${seller}`);
    const { hash } = must(await testnet.call(owner, withdrawUnits(testnet, number)));
    return say(`They are back: ${testnet.link('tx', hash!)}`);
  }
  const answer = await testnet.call(await passerBy(), settleSale(testnet, number));
  if (/contract 209\b/.test(answer.said)) {
    throw new Error(`Nobody has shown the promise false. The warranty ends on ${minute(until)}.`);
  }
  const { value: held, hash } = must(answer);
  const [what, who, to] = held ? ['held', 'seller', seller] : ['was broken', 'buyer', buyer];
  say(`The promise ${what}, so the ${who} gets the ${pretty(kept)} XLM that stayed back.`);
  say(`  ${who.padEnd(12)}${to}`);
  say(`  ${'paid'.padEnd(12)}${testnet.link('tx', hash!)}`);
}

/** A sale that is not over, and the token that it is about. */
async function saleWith(number: number): Promise<{ sale: Sale; token: Asset }> {
  const sale = await readSale(testnet, number);
  if (!sale) throw new Error(`There is no sale ${number}, or it is over.`);
  // Only classic tokens have pots, and their contracts are part of the network. So this is true.
  return { sale, token: parseToken(String(await testnet.read(sale.token, 'name'))) };
}

function must(answer: Answer): Answer {
  if (!answer.ok) throw new Error(whyNot(answer));
  return answer;
}

async function makeToken(): Promise<void> {
  say('Making a test token, with the leftovers that real tokens collect. Half a minute.\n');
  const { token, master, partner, holder } = await furnish(testnet, await passerBy(), 'TRYME');
  const name = `${token.getCode()}:${issuerOf(token)}`;
  say(`${testnet.link('asset', name.replace(':', '-'))}\n`);
  say(`The issuer's key           ${master.secret()}`);
  say(`An old partner's key       ${partner.secret()}`);
  say(`The key of who owns it all ${holder.secret()}`);
  say(`Somebody to send money to  ${partner.publicKey()}\n`);
  say(`npm run dudkey find ${name}`);
  say(`npm run dudkey seal ${name}`);
  say(`npm run dudkey claim ${name}`);
  say(`npm run dudkey sell ${name}`);
}

// ---- What this computer keeps ----

/** Never committed. Holds the new keys of seals that are not finished. */
const KEPT = new URL('../.dudkey/', import.meta.url);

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

// ---- Networks, addresses and keys ----

/** The account of a key that a script has, or that somebody types in. */
async function somebody(question: string): Promise<Party> {
  const key = keysFromScript()?.[0] ?? (await askKey(question));
  if (!key) throw new Error('This does not work without a key.');
  return own(key);
}

/** The same for somebody who only needs XLM. Whoever has no account gets a new one. */
async function whoPays(question: string): Promise<Party> {
  const whole = `${question}, or nothing for a new one with test XLM:`;
  const key = keysFromScript()?.[0] ?? (flags.yes ? undefined : await askKey(whole));
  if (key) return own(key);
  const newcomer = await passerBy();
  say(`A new account with test XLM pays. Its key: ${newcomer.keys[0]!.secret()}\n`);
  return newcomer;
}

/** A new account with free test XLM, to pay for a transaction that anybody may send. */
async function passerBy(): Promise<Party> {
  const newcomer = own(Keypair.random());
  await testnet.fund(newcomer.address);
  return newcomer;
}

function address(text: string): string {
  if (!StrKey.isValidEd25519PublicKey(text)) throw new Error(`Not an account address: ${text}`);
  return text;
}

/** An account that can take XLM. */
async function existing(text: string): Promise<string> {
  if (!(await testnet.account(address(text)))) throw new Error(`There is no account ${text}`);
  return text;
}

/** An amount above zero. */
function something(text: string): bigint {
  const amount = toUnits(text.replaceAll(',', ''));
  if (amount === 0n) throw new Error('That is nothing.');
  return amount;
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

/** Takes the answer from a flag, or asks until there is one that makes sense. Whoever says yes
 * to everything gets the usual answer. */
async function want<T>(
  flag: string | undefined,
  question: string,
  parse: (text: string) => T | Promise<T>,
  usual?: string,
): Promise<T> {
  const given = flag ?? (flags.yes ? usual : undefined);
  if (given !== undefined) return parse(given);
  for (;;) {
    const text = (await ask(usual ? `${question} [${usual}]` : question)) || usual || '';
    try {
      return await parse(text);
    } catch (error) {
      say(`  ${(error as Error).message}`);
    }
  }
}

// ---- Start ----

type Command = (about: string) => Promise<void>;

const ofToken =
  (command: (token: Asset) => Promise<void>): Command =>
  (text) =>
    command(parseToken(text));

const ofSale =
  (command: (sale: number) => Promise<void>): Command =>
  (text) => {
    if (!/^\d{1,9}$/.test(text)) throw new Error('A sale has a number, which "sell" gives it.');
    return command(Number(text));
  };

const COMMANDS: Record<string, Command> = {
  find: ofToken(showWays),
  seal: ofToken(sealToken),
  back: ofToken(backToken),
  pot: ofToken(showPots),
  claim: ofToken(claimPots),
  refund: ofToken(refundPots),
  sell: ofToken(sellSome),
  buy: ofSale(buySome),
  settle: ofSale(settle),
};

try {
  const [name = 'help', text] = positionals;
  const command = COMMANDS[name];
  if (name === 'new' && !flags.help) await makeToken();
  else if (command && !flags.help) await command(text ?? '');
  else {
    say(HELP);
    if (name !== 'help' && !flags.help) process.exitCode = 1;
  }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
