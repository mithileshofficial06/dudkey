/**
 * The whole story on testnet, with real transactions:
 *
 *   npm run demo             run it, with all the links in .dudkey/testnet-run.md
 *   npm run demo -- --save   put them into evidence/ instead, for everybody to see
 *
 * Three tokens start out the same. One is never locked, one is locked the way
 * the guides say, one is sealed. Every attack is tried on all three. The run
 * fails if a single answer is not the expected one.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { Keypair, Operation } from '@stellar/stellar-sdk';
import { fromUnits } from './amount.ts';
import { ATTACKS, type Attack, attempt, byNewKey, sameFor } from './attacks.ts';
import { find, inWords } from './find.ts';
import { type Answer, Net, type Party, type Prepared, TESTNET, own } from './network.ts';
import { deployPot, isWiped, openPot, potContract, readPots } from './pot.ts';
import { type Room, SUPPLY, crowd, furnish, lockByTheBook, must } from './rooms.ts';
import { seal } from './seal.ts';
import { contractOf, issuerOf } from './token.ts';

type Name = 'OPENED' | 'BYBOOK' | 'SEALED';
const NAMES: Name[] = ['OPENED', 'BYBOOK', 'SEALED'];
const REWARD = 100n * 10_000_000n;
const SMALL_CHANGE = 10_000_000n;
const A_MONTH = 30 * 24 * 60 * 60;
const ATTACKERS = 7;
/** On the open token each claim can win a pot of its own. */
const POTS = 5;

process.once('uncaughtException', ({ message }) => {
  console.error(`\n${message}. The run stopped here. Start it again, each run makes new tokens.`);
  process.exit(1);
});

const net = new Net(TESTNET);
const started = Date.now();
const say = (line = '') => console.log(line);
const at = (hash?: string) => (hash ? net.link('tx', hash) : '');
/** The transactions of the lock and of the seal, for the record. */
const steps: { what: string; hash: string }[] = [];
const note = (what: string, { hash = '' }: Answer) => {
  steps.push({ what, hash });
  return at(hash);
};

say('Dudkey on testnet. Every line stands for real transactions.\n');

// ---- Three tokens, the same leftovers in each ----

const banker = own(Keypair.random());
await net.fund(banker.address);
if (await isWiped(net)) {
  const code = await readFile(new URL('../artifacts/dudkey_pot.wasm', import.meta.url));
  const { contract: pot, created } = await deployPot(net, banker, code);
  note('The pot contract, again', created);
  say(`Testnet was wiped, so the pot contract is back at a new place:\n${pot}\n`);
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
const guests = await Promise.all(payers.map((payer) => crowd(net, payer, ATTACKERS)));
const [opened, byBook, sealed] = await Promise.all(
  NAMES.map((name, n) => furnish(net, payers[n]!, name)),
);
const rooms: Record<Name, Room> = { OPENED: opened!, BYBOOK: byBook!, SEALED: sealed! };
for (const name of NAMES)
  say(`${name}  ${net.link('asset', `${name}-${issuerOf(rooms[name].token)}`)}`);

// ---- Money behind the promise, then the usual lock ----

const ends = Math.floor(Date.now() / 1000) + A_MONTH;
const terms = (from: Party, xlm: bigint) => ({
  funder: from.address,
  refundTo: banker.address,
  most: SUPPLY,
  xlm,
  ends,
});
const openedPots = Promise.all(
  guests[0]!.slice(0, POTS).map(async (guest) => {
    const open = openPot(net, rooms.OPENED.token, terms(guest, SMALL_CHANGE));
    return must('pot', await net.call(guest, open));
  }),
);
const bookIssuer = own(rooms.BYBOOK.master);
const bookPromise = openPot(net, rooms.BYBOOK.token, terms(bookIssuer, REWARD));
note('BYBOOK: 100 XLM in the pot', must('pot', await net.call(bookIssuer, bookPromise)));
const guest = guests[1]![0]!;
must('pot', await net.call(guest, openPot(net, rooms.BYBOOK.token, terms(guest, SMALL_CHANGE))));
const book = must('lock', await lockByTheBook(net, rooms.BYBOOK));
await openedPots;

const bookLock = note('BYBOOK: signers off, master key off', book);
say(`\nBYBOOK is locked the way the guides say. No key works any more: ${bookLock}`);
const leftovers = await find(net, rooms.BYBOOK.token);
for (const way of leftovers.ways) say(`  still open: ${inWords(way)}`);
if (leftovers.ways.length !== 2) throw new Error('BYBOOK should have two leftovers');

// ---- The seal ----

say('\nSEALED is sealed:');
const locksmith = Keypair.random();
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
      say(`  check  ${step.ways.length} ways left`);
  }
}

// ---- Every attack on all three ----

type Row = Pick<Attack, 'id' | 'by' | 'what'> & { answers: Partial<Record<Name, Answer>> };
const everything = [...ATTACKS, ...byNewKey(locksmith)];
const rows = new Map(
  everything.map(({ id, by, what }): [string, Row] => [id, { id, by, what, answers: {} }]),
);
const wrong: string[] = [];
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
  const waiting = attacks.filter(({ last }) => !last);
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

say('\nEvery attack on all three tokens. This takes a minute or two.\n');
await attack('OPENED', ATTACKS, guests[0]!);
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

const failed = [...rows.values()].filter(({ answers }) => answers.SEALED?.hash).length;
say(
  `\n${rows.size} attacks on SEALED, none worked. ${failed} of them failed on the ledger itself.`,
);
say(`The pot contract: ${net.link('contract', potContract(net))}`);
say(`${((Date.now() - started) / 60_000).toFixed(1)} minutes`);

const record = {
  network: TESTNET.name,
  ranAt: new Date(started).toISOString(),
  pot: potContract(net),
  tokens: NAMES.map((name) => `${name}:${issuerOf(rooms[name].token)}`),
  asExpected: wrong.length === 0,
  steps,
  attacks: [...rows.values()],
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
function readable({ ranAt, pot, tokens }: { ranAt: string; pot: string; tokens: string[] }) {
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

## The locks

${steps.map(({ what, hash }) => `- [${what}](${at(hash)})`).join('\n')}

## The attacks

A refusal without a link never got onto the ledger: the network turns a transaction with a
wrong signature away at the door. Where a contract does the checking, the failed transaction
is on the ledger, and the link leads to it.

| Who | What | OPENED | BYBOOK | SEALED |
| --- | --- | --- | --- | --- |
${table.join('\n')}
`;
}
