/**
 * The whole story on testnet, with real transactions:
 *
 *   npm run demo             run it, with all the links in .dudkey/testnet-run.md
 *   npm run demo -- --save   put them into evidence/ instead, for everybody to see
 *
 * Three tokens start out the same. One is never locked, one is locked the way
 * the guides say, one is sealed. A fourth was locked long before there were pots,
 * and an exchange puts its own money on it. People buy with a warranty, every
 * attack is tried, and then everybody gets what is theirs. The run fails if a
 * single answer is not the expected one.
 */

import './proxy.ts';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { Keypair, Operation } from '@stellar/stellar-sdk';
import { fromUnits, pretty, toUnits } from './amount.ts';
import { ATTACKS, type Attack, attempt, byNewKey, byThief, sameFor } from './attacks.ts';
import { decideAbout } from './decide.ts';
import { countKeys, find, inWords } from './find.ts';
import {
  type Answer,
  Net,
  type Party,
  type Prepared,
  TESTNET,
  own,
  sleep,
  val,
  xlmContract,
} from './network.ts';
import { DAY } from './plan.ts';
import { deployPot, isWiped, openPot, potContract, readPots, refundPot } from './pot.ts';
import {
  type Room,
  SUPPLY,
  crowd,
  furnish,
  lockByTheBook,
  lockFromTheStart,
  must,
} from './rooms.ts';
import { fillPot, seal } from './seal.ts';
import { contractOf, issuerOf } from './token.ts';
import {
  type Terms,
  buyUnits,
  deployWarranty,
  offerUnits,
  settleSale,
  warrantyContract,
} from './warranty.ts';

type Name = 'OPENED' | 'BYBOOK' | 'SEALED';
const NAMES: Name[] = ['OPENED', 'BYBOOK', 'SEALED'];
const REWARD = 100n * 10_000_000n;
const SMALL_CHANGE = 10_000_000n;
const A_YEAR = 365 * DAY;
const TWO_MINUTES = 2 * 60;
const ATTACKERS = 7;
/** On the open token each claim can win a pot of its own. There is one more, for nobody. */
const POTS = 5;
/** What people buy of a token, for how much, and what the contract keeps back at first. */
const LOT = { units: toUnits('10000'), price: toUnits('50'), kept: toUnits('40') };
const BUYERS = 3;

process.once('uncaughtException', ({ message }) => {
  console.error(`\n${message}. The run stopped here. Start it again, each run makes new tokens.`);
  process.exit(1);
});

const net = new Net(TESTNET);
const started = Date.now();
const say = (line = '') => console.log(line);
const at = (hash?: string) => (hash ? net.link('tx', hash) : '');
interface Step {
  what: string;
  hash: string;
}
/** The transactions of the locks and of the sales, for the record. */
const steps: Step[] = [];
const trades: Step[] = [];
const note = (what: string, { hash = '' }: Answer, list = steps) => {
  list.push({ what, hash });
  return at(hash);
};
/** What was not as expected. */
const wrong: string[] = [];
const mustNot = (what: string, { ok, said }: Answer, reason: RegExp) => {
  if (ok || !reason.test(said)) wrong.push(`${what}: ${said}`);
};

say('Dudkey on testnet. Every line stands for real transactions.\n');

// ---- Three tokens, the same leftovers in each ----

const banker = own(Keypair.random());
await net.fund(banker.address);
/** What CI builds out of contracts/, on every push. */
const code = (name: string) =>
  readFile(new URL(`../artifacts/dudkey_${name}.wasm`, import.meta.url));
if (await isWiped(net)) {
  const pot = await deployPot(net, banker, await code('pot'));
  const warranty = await deployWarranty(net, banker, await code('warranty'));
  note('The pot contract, again', pot.created);
  note('The warranty, again', warranty.created);
  say(`Testnet was wiped, so the pot contract is back at a new place:\n${pot.contract}\n`);
}
const contracts = { pot: potContract(net), warranty: warrantyContract(net) };
/** The sha256 of the code that testnet runs under these addresses today. */
const running: Record<string, string> = {};
for (const [name, contract] of Object.entries(contracts)) {
  const onLedger = await net.ask((server) => server.getContractWasmByContractId(contract));
  running[name] = createHash('sha256').update(onLedger).digest('hex');
  if (!(await code(name)).equals(onLedger)) wrong.push(`${name}: testnet has other code`);
}
const payers = [0, 1, 2].map(() => own(Keypair.random())) as [Party, Party, Party];
must(
  'payers',
  await net.send(
    banker,
    payers.map(({ address }) =>
      Operation.createAccount({ destination: address, startingBalance: '3000' }),
    ),
  ),
);
const guests = await Promise.all(payers.map((payer) => crowd(net, payer, ATTACKERS + BUYERS)));
/** Some of them buy units. The others are the attackers. */
const buyers = guests.map((people) => people.splice(ATTACKERS));
const [opened, byBook, sealed] = await Promise.all(
  NAMES.map((name, n) => furnish(net, payers[n]!, name)),
);
const rooms: Record<Name, Room> = { OPENED: opened!, BYBOOK: byBook!, SEALED: sealed! };
for (const name of NAMES) {
  say(`${name}  ${net.link('asset', `${name}-${issuerOf(rooms[name].token)}`)}`);
}

// ---- How the attacks are made ----

type Row = Pick<Attack, 'id' | 'by' | 'what'> & { answers: Partial<Record<Name, Answer>> };
/** The new key that seals the third token. It gets its turn as well. */
const locksmith = Keypair.random();
/** Somebody with a copy of its master key adds this one, right before the old keys go off. */
const slippedIn = Keypair.random();
const everything = [...ATTACKS, ...byNewKey(locksmith), ...byThief(slippedIn)];
const rows = new Map(
  everything.map(({ id, by, what }): [string, Row] => [id, { id, by, what, answers: {} }]),
);
/** Contract calls as they were on the open token, where all of them work. */
const worked = new Map<string, Prepared>();

function judge(name: Name, attack: Attack, answer: Answer): void {
  const shouldWork = name === 'OPENED' ? !attack.openSays : name === 'BYBOOK' && attack.leaks;
  const reason = name === 'OPENED' ? attack.openSays : attack.refusal;
  const right = shouldWork ? answer.ok : !answer.ok && reason?.test(answer.said);
  if (!right) wrong.push(`${name}, ${attack.by}, ${attack.what}: ${answer.said}`);
}

async function attack(name: Name, attacks: Attack[], people: Party[]): Promise<void> {
  const room = rooms[name];
  const pots = (await readPots(net, room.token)).length;
  const run = async (attack: Attack, me: Party) => {
    const model = worked.get(attack.id);
    const answer = await attempt(
      net,
      me,
      attack.act(net, room, me, pots),
      model && moved(model, name, me),
    );
    if (name === 'OPENED' && answer.prepared) worked.set(attack.id, answer.prepared);
    const { ok, said, hash } = answer;
    judge(name, attack, answer);
    rows.get(attack.id)!.answers[name] = { ok, said, ...(hash && { hash }) };
  };
  // What the usual lock forgets comes first, while the warranties are still good.
  const leaks = (one: Attack) => Number(one.leaks ?? false);
  const waiting = attacks.filter(({ last }) => !last).sort((a, b) => leaks(b) - leaks(a));
  await Promise.all(
    people.map(async (me) => {
      for (let next = waiting.shift(); next; next = waiting.shift()) await run(next, me);
    }),
  );
  for (const last of attacks.filter(({ last }) => last)) await run(last, people[0]!);
}

/** A call on the open token, turned into the same call on another one. */
function moved(model: Prepared, name: Name, me: Party): Prepared {
  const [from, to] = [rooms.OPENED, rooms[name]];
  const names: [string, string][] = [
    [contractOf(net, from.token), contractOf(net, to.token)],
    [issuerOf(from.token), issuerOf(to.token)],
    [from.partner.publicKey(), to.partner.publicKey()],
    [from.holder.publicKey(), to.holder.publicKey()],
    ['OPENED', name],
    ...guests[0]!.map(({ address }): [string, string] => [address, me.address]),
  ];
  // They have fewer pots, so several claims go for the last one.
  const last = name === 'SEALED' ? 0 : 1;
  for (let pot = last + 1; pot < POTS; pot++) names.push([`{"u32":${pot}}`, `{"u32":${last}}`]);
  return sameFor(model, names);
}

// ---- Money behind the promise, then the usual lock ----

const now = Math.floor(Date.now() / 1000);
const ends = now + A_YEAR;
const terms = (from: Party, xlm: bigint, end = ends) => ({
  funder: from.address,
  refundTo: banker.address,
  most: SUPPLY,
  xlm,
  ends: end,
});
const smallPots = guests[0]!.slice(0, POTS + 1).map(async (guest) => {
  const promise = terms(guest, SMALL_CHANGE, now + TWO_MINUTES);
  must('pot', await net.call(guest, openPot(net, rooms.OPENED.token, promise)));
});
/** Asks for the money of the one pot that nobody will win. */
const giveBack = () => net.call(banker, refundPot(net, rooms.OPENED.token, POTS));
// Nobody will lock this one, so everybody can start with it.
const onOpened = Promise.all(smallPots).then(async () => {
  mustNot('OPENED, money back before the end', await giveBack(), /contract 109/);
  await attack('OPENED', ATTACKS, guests[0]!);
});
const bookIssuer = own(rooms.BYBOOK.master);
const bookPromise = openPot(net, rooms.BYBOOK.token, terms(bookIssuer, REWARD));
note('BYBOOK: 100 XLM in the pot', must('pot', await net.call(bookIssuer, bookPromise)));
const guest = guests[1]![0]!;
must('pot', await net.call(guest, openPot(net, rooms.BYBOOK.token, terms(guest, SMALL_CHANGE))));
const book = must('lock', await lockByTheBook(net, rooms.BYBOOK));

const bookLock = note('BYBOOK: signers off, master key off', book);
say(`\nBYBOOK is locked the way the guides say. No key works any more: ${bookLock}`);
const leftovers = await find(net, rooms.BYBOOK.token);
for (const way of leftovers.ways) say(`  still open: ${inWords(way)}`);
if (leftovers.ways.length !== 2) throw new Error('BYBOOK should have two leftovers');

// ---- The seal ----

say('\nSEALED is sealed:');
const tell = (step: string, what: string, answer: Answer) =>
  say(`  ${step.padEnd(5)}  ${what.padEnd(46)}${note(`SEALED: ${what}`, answer)}`);
/** Paid by the thief, so the next transaction of the issuer is still good. */
const strike = async () => {
  const signer = { ed25519PublicKey: slippedIn.publicKey(), weight: 1 };
  const add = Operation.setOptions({ source: issuerOf(rooms.SEALED.token), signer });
  return must('thief', await net.send(guests[2]![1]!, [add], [rooms.SEALED.master]));
};

/** How many keys there were, how many allowances had to go, and what was left. */
const seen = { found: 0, cleaned: 0, left: -1 };
for await (const step of seal(net, rooms.SEALED.token, {
  keys: [rooms.SEALED.master],
  fresh: locksmith,
  refundTo: banker.address,
  pot: { most: SUPPLY, xlm: REWARD, ends },
})) {
  switch (step.step) {
    case 'find':
      seen.found = countKeys(step.ways);
      say(`  find   ${step.ways.length} ways to make more`);
      for (const way of step.ways) say(`         ${inWords(way)}`);
      // The seal has looked, and has not changed anything yet. Nobody could strike later.
      tell('thief', 'adds a key, with a copy of the master key', await strike());
      break;
    case 'swap':
      tell('swap', 'old keys off, a new one on, offers cancelled', step.answer);
      break;
    case 'clean':
      // The key of the thief was not there when we looked, so it is no leftover of the team.
      seen.cleaned = step.closed.filter(({ way }) => way !== 'sign').length;
      for (const [at, answer] of step.answers.entries()) {
        const isKey = step.closed[at]!.way === 'sign';
        tell('clean', isKey ? 'the key of the thief is off' : 'an allowance set to zero', answer);
      }
      if (!step.closed.some(({ way }) => way === 'sign')) wrong.push('SEALED: no thief was seen');
      break;
    case 'pot':
      tell('pot', `${fromUnits(REWARD)} XLM for whoever still gets in`, step.answer);
      break;
    case 'lock':
      tell('lock', 'the new key turns itself off', step.answer);
      break;
    case 'check':
      seen.left = step.findings.ways.length;
      say(`  check  ${step.findings.ways.length} ways left`);
  }
}

// ---- A token that was locked before there were pots ----

const bank = guests[2]![0]!;
const old = await lockFromTheStart(net, banker, 'BACKED');
const oldFindings = await find(net, old.token);
if (oldFindings.ways.length > 0 || !oldFindings.complete) wrong.push('BACKED: something is open');
const oldPromise = { ...terms(bank, REWARD / 2n), refundTo: bank.address };
const { answer: backed } = await fillPot(net, old.token, bank, oldPromise, oldFindings.hasContract);
note('BACKED: made, handed out and locked in one transaction', old.lock);
say(`\nBACKED  ${net.link('asset', `BACKED-${issuerOf(old.token)}`)}`);
say(
  'Its issuer is locked, so it can put nothing in a pot any more. An exchange that lists it can:',
);
say(`  50 XLM on it  ${note('BACKED: 50 XLM of an exchange in the pot', backed)}`);

// ---- People who buy with a warranty ----

type Shop = Pick<Room, 'token' | 'holder' | 'others'>;
const shops: Record<string, Shop> = { ...rooms, BACKED: old };
/** Somebody offers units of a token. Whoever buys them relies on its first pot. */
const offer = (name: string, time: number) => {
  const { token, holder } = shops[name]!;
  const lot: Terms = { ...LOT, time };
  return net.call(
    own(holder),
    offerUnits(net, token, { seller: holder.publicKey(), pot: 0, ...lot }),
  );
};

/** Sells some units. The buyer has never held the token, and gets a trustline on the way. */
async function sell(name: string, buyer: Party, time: number) {
  const offered = must('offer', await offer(name, time));
  const number = Number(offered.value);
  note(`${name}: offered with a warranty`, offered, trades);
  const paid = must('buy', await net.call(buyer, buyUnits(net, number, buyer.address, SUPPLY)));
  (shops[name]!.others ??= []).push(buyer.address);
  say(`  ${name}  ${note(`${name}: bought`, paid, trades)}`);
  return { name, buyer, number };
}

await onOpened;
const [units, price, kept] = [pretty(LOT.units), fromUnits(LOT.price), fromUnits(LOT.kept)];
say(`\nFive people pay ${price} XLM for ${units} units each. They have the units at once, and`);
say(`${kept} XLM stay with the contract for now. Whoever makes one more unit in front of the pot`);
say('sends that money back to the buyers.');
const sales = await Promise.all([
  ...buyers[1]!.map((buyer) => sell('BYBOOK', buyer, 10 * 60)),
  sell('SEALED', buyers[2]![0]!, 60),
  sell('BACKED', buyers[2]![1]!, 60),
]);
const refused = await offer('OPENED', 60);
say(`  OPENED  ${refused.ok ? 'WORKS' : 'refused, because its first pot is broken by now'}`);
mustNot('OPENED, warranty', refused, /contract 203/);

// ---- Every attack on all three ----

say('\nEvery attack on all three tokens. This takes about a minute.\n');
await Promise.all([
  attack('BYBOOK', ATTACKS, guests[1]!),
  attack('SEALED', everything, guests[2]!),
]);

const word = (answer?: Answer) => (answer ? (answer.ok ? 'WORKS' : 'refused') : '');
say(`${'who'.padEnd(12)}${'what'.padEnd(54)}${NAMES.map((name) => name.padEnd(9)).join('')}`);
for (const { by, what, answers } of rows.values()) {
  say(
    `${by.padEnd(12)}${what.padEnd(54)}${NAMES.map((name) => word(answers[name]).padEnd(9)).join('')}`,
  );
}

// ---- What is left ----

const [bookPot, sealedPot, open] = await Promise.all([
  readPots(net, rooms.BYBOOK.token).then(([pot]) => pot!),
  readPots(net, rooms.SEALED.token).then(([pot]) => pot!),
  find(net, rooms.SEALED.token),
]);
const taken = `${fromUnits(bookPot.xlm)} XLM, ${bookPot.state}`;
say(`\nBYBOOK's pot: ${taken}${bookPot.broken ? `, taken with an old ${bookPot.broken.how}` : ''}`);
say(`SEALED's pot: ${fromUnits(sealedPot.xlm)} XLM, ${sealedPot.state}`);
if (bookPot.broken?.how !== 'allowance') wrong.push('BYBOOK: the pot should be gone');
if (sealedPot.state !== 'open') wrong.push('SEALED: the pot should still be there');
if (open.ways.length > 0) wrong.push('SEALED: something is open');

/** Asks again for as long as a contract says that it is too early. */
async function patiently(what: string, ask: () => Promise<Answer>): Promise<Answer> {
  for (;;) {
    const answer = await ask();
    if (answer.ok || !/contract (109|209)/.test(answer.said)) return must(what, answer);
    await sleep(3000);
  }
}

const owns = (token: Room['token'] | undefined, { address }: Party) =>
  net.read(
    token ? contractOf(net, token) : xlmContract(net),
    'balance',
    val.address(address),
  ) as Promise<bigint>;
/** Asks until the warranty is over, or until somebody has broken the pot. */
async function settle({ name, buyer, number }: (typeof sales)[number]): Promise<void> {
  const before = await owns(undefined, buyer);
  // It does not matter who asks. Here somebody does who has nothing to do with it.
  const settled = await patiently('settle', () => net.call(banker, settleSale(net, number)));
  const held = settled.value === true;
  const words = held
    ? `the promise held, so the seller gets the other ${kept} XLM`
    : `the promise was broken, so the buyer gets ${kept} XLM back`;
  say(`  ${name}  ${words}: ${note(`${name}: ${words}`, settled, trades)}`);
  if (held === (name === 'BYBOOK')) wrong.push(`${name}, warranty: it went the wrong way`);
  if ((await owns(undefined, buyer)) - before !== (held ? 0n : LOT.kept)) {
    wrong.push(`${name}, warranty: the buyer has the wrong amount of money`);
  }
  if ((await owns(shops[name]!.token, buyer)) !== LOT.units) {
    wrong.push(`${name}, warranty: the buyer should still have the units`);
  }
}
say('\nWhat becomes of the money that stayed:');
await Promise.all(sales.map(settle));
const again = await offer('BYBOOK', 60);
say(`  BYBOOK  ${again.ok ? 'STILL SOLD' : 'nobody can offer it on that pot any more'}`);
mustNot('BYBOOK, warranty', again, /contract 203/);

const refund = await patiently('refund', giveBack);
say(`\nNobody won the last pot of OPENED in time, so its money went back: ${at(refund.hash)}`);
mustNot('OPENED, money back twice', await giveBack(), /contract 108/);

// ---- What somebody is told who has to decide ----

say('\nAn exchange asks whether to list them. The money has to stay for 30 days at least:');
const decisions: { name: string; yes: boolean; why: string }[] = [];
for (const name of ['BYBOOK', 'SEALED', 'BACKED']) {
  const { yes, rules } = await decideAbout(net, shops[name]!.token, { days: 30 });
  const why = rules.flatMap((rule) => (rule.ok === yes ? [rule.why] : [])).join('. ');
  decisions.push({ name, yes, why });
  say(`  ${name}  ${yes ? 'yes' : 'no '}  ${why}`);
  if (yes === (name === 'BYBOOK')) wrong.push(`${name}: the exchange was told the wrong thing`);
}

const failed = [...rows.values()].filter(({ answers }) => answers.SEALED?.hash).length;
say(
  `\n${rows.size} attacks on SEALED, none worked. ${failed} of them failed on the ledger itself.`,
);
say(`The pot contract: ${net.link('contract', contracts.pot)}`);
say(`${((Date.now() - started) / 60_000).toFixed(1)} minutes`);

const record = {
  network: TESTNET.name,
  ranAt: new Date(started).toISOString(),
  pot: contracts.pot,
  code: running,
  tokens: Object.entries(shops).map(([name, { token }]) => `${name}:${issuerOf(token)}`),
  asExpected: wrong.length === 0,
  steps,
  seal: seen,
  attacks: [...rows.values()],
  warranty: { contract: contracts.warranty, trades },
  refund: refund.hash!,
  decisions,
};
const folder = process.argv.includes('--save') ? 'evidence' : '.dudkey';
const place = new URL(`../${folder}/`, import.meta.url);
await mkdir(place, { recursive: true });
await writeFile(new URL('testnet-run.json', place), `${JSON.stringify(record, null, 2)}\n`);
await writeFile(new URL('testnet-run.md', place), readable(record));
say(`Every transaction with its link: ${folder}/testnet-run.md`);
if (wrong.length > 0) {
  console.error(`\nNOT AS EXPECTED:\n${wrong.join('\n')}`);
  process.exitCode = 1;
}

/** The same results for people, with a link behind every answer that is on the ledger. */
function readable({ ranAt, pot, code, tokens, refund }: typeof record) {
  const cell = (answer?: Answer) => {
    if (!answer) return '';
    const text = answer.ok ? '**works**' : 'refused';
    return answer.hash ? `[${text}](${at(answer.hash)})` : text;
  };
  const table = [...rows.values()].map(
    ({ by, what, answers }) =>
      `| ${by} | ${what} | ${NAMES.map((name) => cell(answers[name])).join(' | ')} |`,
  );
  return `# A full run on testnet

Written by \`npm run demo -- --save\` on ${ranAt.slice(0, 16).replace('T', ' ')} UTC. The network's own words for each
refusal are in [testnet-run.json](testnet-run.json).

- Pot contract: [${pot}](${net.link('contract', pot)})
${tokens.map((token) => `- ${token.split(':')[0]}: [${token.split(':')[1]}](${net.link('asset', token.replace(':', '-'))})`).join('\n')}

First the run compared both contracts on testnet with the code in [artifacts](../artifacts),
byte for byte. CI builds that code from the source on every push. The sha256 of what testnet ran:

- the pot: \`${code['pot']}\`
- the warranty: \`${code['warranty']}\`

## The locks

${steps.map(({ what, hash }) => `- [${what}](${at(hash)})`).join('\n')}

## Five people who bought with a warranty

[The warranty](../contracts/warranty/src/lib.rs) is a contract of its own, at
[${contracts.warranty}](${net.link('contract', contracts.warranty)}).
Each buyer paid ${price} XLM, and ${kept} of them stayed there at first. Then the attacks below
were tried. One proof at the pot of BYBOOK was enough for all three who had bought it.

${trades.map(({ what, hash }) => `- [${what}](${at(hash)})`).join('\n')}

## A pot that nobody won

Somebody put 1 XLM behind OPENED for two minutes, and nobody claimed it. Before the end the
contract kept the money. After that [it went back](${at(refund)}), and a second time
the contract refused.

## What an exchange is told

[The rule](../src/decide.ts) that \`npm run dudkey decide\` uses, for money that has to stay for 30 days:

${decisions.map(({ name, yes, why }) => `- ${name}: **${yes ? 'yes' : 'no'}**. ${why}.`).join('\n')}

## The attacks

A refusal without a link never got onto the ledger: the network turns a transaction with a
wrong signature away at the door. Where a contract does the checking, the failed transaction
is on the ledger, and the link leads to it.

| Who | What | OPENED | BYBOOK | SEALED |
| --- | --- | --- | --- | --- |
${table.join('\n')}
`;
}
