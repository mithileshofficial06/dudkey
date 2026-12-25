/**
 * The one claim that needs nobody's key, at its largest: 199 accounts own more than a pot
 * allows, and a stranger shows it by naming them all in one transaction. Testnet only.
 *
 *   node scripts/holders.ts          try it, 2 minutes
 *   node scripts/holders.ts --save   and keep the record in evidence/
 */

import { writeFile } from 'node:fs/promises';
import { Asset, Keypair, Operation, type xdr } from '@stellar/stellar-sdk';
import { fromUnits, pretty, toUnits } from '../src/amount.ts';
import { HOLDERS_AT_ONCE } from '../src/find.ts';
import { Net, TESTNET, own } from '../src/network.ts';
import { claimPot, openPot, potContract, readPots } from '../src/pot.ts';
import { investigate } from '../src/proof.ts';
import { must } from '../src/rooms.ts';
import { deployContract } from '../src/token.ts';

/** What one transaction has room for. One of the signatures is that of the payer. */
const OPERATIONS = 100;
const SIGNERS = 19;
const EACH = toUnits('10');
const REWARD = toUnits('100');
const A_DAY = 24 * 60 * 60;

const net = new Net(TESTNET);
const started = new Date();
const [bank, funder, finder] = [1, 2, 3].map(() => own(Keypair.random())) as [
  ReturnType<typeof own>,
  ReturnType<typeof own>,
  ReturnType<typeof own>,
];
const issuer = Keypair.random();
const token = new Asset('CROWD', issuer.publicKey());
const holders = Array.from({ length: HOLDERS_AT_ONCE }, () => Keypair.random());

/** Does the same for everybody, as many at a time as fit into one transaction. */
async function forAll(
  size: number,
  operation: (holder: Keypair) => xdr.Operation,
  signers: (some: Keypair[]) => Keypair[] = () => [],
) {
  for (let first = 0; first < holders.length; first += size) {
    const some = holders.slice(first, first + size);
    must('holders', await net.send(bank, some.map(operation), signers(some)));
  }
}

await net.fund(bank.address);
const create = (destination: string, startingBalance: string) =>
  Operation.createAccount({ destination, startingBalance });
must(
  'accounts',
  await net.send(bank, [
    create(issuer.publicKey(), '10'),
    create(funder.address, '200'),
    create(finder.address, '20'),
  ]),
);
await forAll(OPERATIONS, (holder) => create(holder.publicKey(), '2'));
await forAll(
  SIGNERS,
  (holder) => Operation.changeTrust({ source: holder.publicKey(), asset: token }),
  (some) => some,
);
await forAll(
  OPERATIONS,
  (holder) =>
    Operation.payment({
      source: issuer.publicKey(),
      destination: holder.publicKey(),
      asset: token,
      amount: fromUnits(EACH),
    }),
  () => [issuer],
);
must('contract', await net.call(bank, deployContract(token)));

// One unit less than they own, so that not one of them can be left out.
const held = EACH * BigInt(holders.length);
const { time } = await net.now();
const promise = {
  funder: funder.address,
  refundTo: funder.address,
  most: held - 1n,
  xlm: REWARD,
  ends: time + A_DAY,
};
must('pot', await net.call(funder, openPot(net, token, promise)));

const { against } = await investigate(net, token);
const found = await against(promise);
if ('why' in found) throw new Error(found.why);
if (found.proof.by !== 'holders') throw new Error(`Not this proof: ${found.proof.by}`);
const claim = claimPot(net, token, 0, finder.address, found.proof);
const { trial } = await net.prepare(finder.address, claim);
const { resources } = trial.transactionData.build();
const answer = must('claim', await net.call(finder, claim));
const [pot] = await readPots(net, token);
if (pot?.state !== 'broken' || pot.broken?.finder !== finder.address) {
  throw new Error('The pot should be gone');
}

const record = {
  network: TESTNET.name,
  ranAt: started.toISOString(),
  pot: potContract(net),
  token: `CROWD:${issuer.publicKey()}`,
  holders: found.proof.holders.length,
  held: fromUnits(held),
  promised: fromUnits(promise.most),
  claim: answer.hash!,
  entries: resources.footprint.readOnly.length + resources.footprint.readWrite.length,
  instructions: resources.instructions,
  fee: fromUnits(BigInt(trial.minResourceFee)),
};
console.log(`${record.holders} accounts own ${pretty(held)} CROWD, and ${record.promised} were`);
console.log(`promised. A stranger named them all and got ${fromUnits(REWARD)} XLM:`);
console.log(net.link('tx', record.claim));
console.log(record);
if (process.argv.includes('--save')) {
  const file = new URL('../evidence/holders.json', import.meta.url);
  await writeFile(file, `${JSON.stringify(record, null, 2)}\n`);
}
