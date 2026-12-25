/**
 * The whole story on testnet, with real transactions:
 *
 *   npm run demo             run it, with all the links in .dudkey/testnet-run.md
 *   npm run demo -- --save   put them into evidence/ instead, for everybody to see
 *
 * Three tokens start out the same. One is never locked, one is locked the way
 * the guides say, one is sealed. An exchange tries to sell units of each, with
 * the pot as its only guide. Every attack is tried on all three. The run fails
 * if a single answer is not the expected one.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { Keypair, Operation } from '@stellar/stellar-sdk';
import { fromUnits, pretty, toUnits } from './amount.ts';
import { ATTACKS, type Attack, attempt, byNewKey, sameFor } from './attacks.ts';
import { buyUnits, deployDesk, deskContract, offerUnits, settleSale } from './desk.ts';
import { find, inWords } from './find.ts';
import {
  type Answer,
  Net,
  type Party,
  type Prepared,
  TESTNET,
  own,
  sleep,
  val,
} from './network.ts';
import { deployPot, isWiped, openPot, potContract, readPots, refundPot } from './pot.ts';
import { type Room, SUPPLY, crowd, furnish, lockByTheBook, must } from './rooms.ts';
import { seal } from './seal.ts';
import { contractOf, issuerOf } from './token.ts';

type Name = 'OPENED' | 'BYBOOK' | 'SEALED';
const NAMES: Name[] = ['OPENED', 'BYBOOK', 'SEALED'];
const REWARD = 100n * 10_000_000n;
const SMALL_CHANGE = 10_000_000n;
const A_MONTH = 30 * 24 * 60 * 60;
const TWO_MINUTES = 2 * 60;
const ATTACKERS = 7;
/** On the open token each claim can win a pot of its own. There is one more, for nobody. */
const POTS = 5;
/** What the exchange sells of each token, and for how much. */
const FOR_SALE = toUnits('10000');
const PRICE = toUnits('50');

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
/** The transactions of the locks and of the exchange, for the record. */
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
  const desk = await deployDesk(net, banker, await code('desk'));
  note('The pot contract, again', pot.created);
  note('The desk, again', desk.created);
  say(`Testnet was wiped, so the pot contract is back at a new place:\n${pot.contract}\n`);
}
const contracts = { pot: potContract(net), desk: deskContract(net) };
for (const [name, contract] of Object.entries(contracts)) {
  const onLedger = await net.ask((server) => server.getContractWasmByContractId(contract));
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
const guests = await Promise.all(payers.map((payer) => crowd(net, payer, ATTACKERS + 1)));
/** One of them buys at the desk. The others are the attackers. */
const buyers = guests.map((people) => people.pop()!);
const [opened, byBook, sealed] = await Promise.all(
  NAMES.map((name, n) => furnish(net, payers[n]!, name)),
);
const rooms: Record<Name, Room> = { OPENED: opened!, BYBOOK: byBook!, SEALED: sealed! };
for (const name of NAMES) {
  rooms[name].other = contracts.desk;
  say(`${name}  ${net.link('asset', `${name}-${issuerOf(rooms[name].token)}`)}`);
}

// ---- How the attacks are made ----

type Row = Pick<Attack, 'id' | 'by' | 'what'> & { answers: Partial<Record<Name, Answer>> };
/** The new key that seals the third token. It gets its turn as well. */
const locksmith = Keypair.random();
const everything = [...ATTACKS, ...byNewKey(locksmith)];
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
  // What the usual lock forgets comes first, while the money still waits at the desk.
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
const ends = now + A_MONTH;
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
for await (const step of seal(net, rooms.SEALED.token, {
  keys: [rooms.SEALED.master],
  fresh: locksmith,
  refundTo: banker.address,
  pot: { most: SUPPLY, xlm: REWARD, ends },
})) {
  switch (step.step) {
    case 'find':
      say(`  find   ${step.ways.length} ways to make more`);
      for (const way of step.ways) say(`         ${inWords(way)}`);
      break;
    case 'swap':
      tell('swap', 'old keys off, a new one on, offers cancelled', step.answer);
      break;
    case 'clean':
      for (const answer of step.answers) tell('clean', 'an allowance set to zero', answer);
      break;
    case 'pot':
      tell('pot', `${fromUnits(REWARD)} XLM for whoever still gets in`, step.answer);
      break;
    case 'lock':
      tell('lock', 'the new key turns itself off', step.answer);
      break;
    case 'check':
      say(`  check  ${step.findings.ways.length} ways left`);
  }
}

// ---- An exchange that relies on the pots ----

/** Somebody offers units at the desk, for whoever trusts the first pot of the token. */
const offer = (name: Name) => {
  const { token, holder } = rooms[name];
  const terms = { seller: holder.publicKey(), pot: 0, units: FOR_SALE, price: PRICE };
  return net.call(own(holder), offerUnits(net, token, terms));
};
const goods = (name: Name) => `${pretty(FOR_SALE)} ${name} for ${fromUnits(PRICE)} XLM`;

/** Sells some units. The buyer has never held the token, and gets a trustline on the way. */
async function sell(name: Name, buyer: Party): Promise<number> {
  const offered = must('offer', await offer(name));
  const sale = Number(offered.value);
  note(`${name}: ${goods(name)} at the desk`, offered, trades);
  const paid = must('buy', await net.call(buyer, buyUnits(net, sale, buyer.address, SUPPLY)));
  say(`  ${name}  ${goods(name)}. The money waits: ${note(`${name}: paid`, paid, trades)}`);
  return sale;
}

await onOpened;
say(
  '\nThe desk is an example of an exchange. It sells a token only if its issuer has money in a pot:',
);
const [refused, ...sales] = await Promise.all([
  offer('OPENED'),
  sell('BYBOOK', buyers[1]!),
  sell('SEALED', buyers[2]!),
]);
say(`  OPENED  ${refused.ok ? 'WORKS' : 'refused, because its issuer has put nothing in a pot'}`);
mustNot('OPENED, desk', refused, /contract 203/);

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
    if (answer.ok || !/contract (109|211)/.test(answer.said)) return must(what, answer);
    await sleep(3000);
  }
}

/** Asks until the wait is over, or until somebody has broken the pot. */
async function settle(name: Name, sale: number, by: Party): Promise<boolean> {
  const settled = await patiently('settle', () => net.call(by, settleSale(net, sale)));
  const held = settled.value === true;
  const words = held
    ? 'the promise held, so the buyer has the units and the seller the money'
    : 'the pot is gone, so the sale is off and the buyer has the money back';
  say(`  ${name}  ${words}: ${note(`${name}: ${words}`, settled, trades)}`);
  return held;
}
say('\nAt the desk:');
const outcomes = await Promise.all([
  settle('BYBOOK', sales[0]!, buyers[1]!),
  settle('SEALED', sales[1]!, buyers[2]!),
]);
if (outcomes[0]) wrong.push('BYBOOK, desk: this sale should be off');
if (!outcomes[1]) wrong.push('SEALED, desk: this sale should count');
const owns = (name: Name, { address }: Party) =>
  net.read(contractOf(net, rooms[name].token), 'balance', val.address(address));
if ((await owns('BYBOOK', buyers[1]!)) !== 0n) wrong.push('BYBOOK, desk: units for nothing');
if ((await owns('SEALED', buyers[2]!)) !== FOR_SALE) wrong.push('SEALED, desk: no units');
const again = await offer('BYBOOK');
say(`  BYBOOK  ${again.ok ? 'STILL SOLD' : 'nobody can offer it here any more'}`);
mustNot('BYBOOK, desk', again, /contract 204/);

const refund = await patiently('refund', giveBack);
say(`\nNobody won the last pot of OPENED in time, so its money went back: ${at(refund.hash)}`);
mustNot('OPENED, money back twice', await giveBack(), /contract 108/);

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
  tokens: NAMES.map((name) => `${name}:${issuerOf(rooms[name].token)}`),
  asExpected: wrong.length === 0,
  steps,
  attacks: [...rows.values()],
  desk: { contract: contracts.desk, trades },
  refund: refund.hash!,
};
const folder = process.argv.includes('--save') ? 'evidence' : '.dudkey';
const kept = new URL(`../${folder}/`, import.meta.url);
await mkdir(kept, { recursive: true });
await writeFile(new URL('testnet-run.json', kept), `${JSON.stringify(record, null, 2)}\n`);
await writeFile(new URL('testnet-run.md', kept), readable(record));
say(`Every transaction with its link: ${folder}/testnet-run.md`);
if (wrong.length > 0) {
  console.error(`\nNOT AS EXPECTED:\n${wrong.join('\n')}`);
  process.exitCode = 1;
}

/** The same results for people, with a link behind every answer that is on the ledger. */
function readable({ ranAt, pot, tokens, refund }: typeof record) {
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
byte for byte. CI builds that code from the source on every push.

## The locks

${steps.map(({ what, hash }) => `- [${what}](${at(hash)})`).join('\n')}

## An exchange that relies on the pots

[The desk](../contracts/desk/src/lib.rs) is an example, at
[${contracts.desk}](${net.link('contract', contracts.desk)}).
It would not take OPENED, because the issuer has put nothing in a pot. While the money waited
for the other two, the attacks below were tried.

${trades.map(({ what, hash }) => `- [${what}](${at(hash)})`).join('\n')}

## A pot that nobody won

Somebody put 1 XLM behind OPENED for two minutes, and nobody claimed it. Before the end the
contract kept the money. After that [it went back](${at(refund)}), and a second time
the contract refused.

## The attacks

A refusal without a link never got onto the ledger: the network turns a transaction with a
wrong signature away at the door. Where a contract does the checking, the failed transaction
is on the ledger, and the link leads to it.

| Who | What | OPENED | BYBOOK | SEALED |
| --- | --- | --- | --- | --- |
${table.join('\n')}
`;
}
