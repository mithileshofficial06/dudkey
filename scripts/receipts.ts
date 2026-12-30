/**
 * Reads every transaction of the recorded run back from the network, those of the four sales with
 * one proof, and those that the README and docs/details.md link to. It keeps what it says in
 * evidence/receipts.json: who got how much from whom, in which ledger. The pages show that, also
 * when the test network has started from zero again. `npm run verify` is this with `--check`, which
 * changes nothing. It compares the file with the network, and fails if one of them says something else.
 */

import '../src/proxy.ts';
import { readFile, writeFile } from 'node:fs/promises';
import { Net, TESTNET } from '../src/network.ts';
import { NoSuchTransaction, type Receipt, inWords, readReceipt } from '../src/receipt.ts';

const FILE = new URL('../evidence/receipts.json', import.meta.url);
const read = (path: string) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

interface Step {
  what: string;
  hash: string;
}
interface Run {
  steps: Step[];
  attacks: { answers: Record<string, { hash?: string }> }[];
  warranty: { trades: Step[] };
  refund: string;
}
interface Race {
  opened: string[];
  proof: string;
  sales: { offered: string; bought: string; settled: string }[];
}
const run: Run = JSON.parse(await read('evidence/testnet-run.json'));
const race: Race = JSON.parse(await read('evidence/deadlines.json'));
const told = (await read('README.md')) + (await read('docs/details.md'));
const linked = [...told.matchAll(/(?:testnet\/tx\/|receipt\/\?)([0-9a-f]{64})/g)];
const hashes = new Set([
  ...[...run.steps, ...run.warranty.trades].map(({ hash }) => hash),
  ...run.attacks.flatMap(({ answers }) => Object.values(answers).flatMap(({ hash }) => hash ?? [])),
  run.refund,
  ...race.opened,
  race.proof,
  ...race.sales.flatMap(({ offered, bought, settled }) => [offered, bought, settled]),
  ...linked.map(([, hash]) => hash!),
]);

const net = new Net(TESTNET);
/** Those that the network does not know any more. */
const forgotten: string[] = [];
const receipts: Receipt[] = [];
const left = [...hashes];
// A few at a time keep the servers happy.
const reader = async () => {
  for (let hash = left.pop(); hash; hash = left.pop()) {
    try {
      receipts.push(await readReceipt(net, hash));
    } catch (error) {
      if (!(error instanceof NoSuchTransaction)) throw error;
      forgotten.push(hash);
    }
  }
};
await Promise.all(Array.from({ length: 5 }, reader));
receipts.sort((a, b) => a.time.localeCompare(b.time) || a.transaction.localeCompare(b.transaction));
for (const receipt of receipts) console.log(`${receipt.time}  ${inWords(receipt).title}`);

if (receipts.length === 0) {
  // A few times a year testnet starts from zero. Then the file is all that is left, and stays.
  console.log('Testnet does not know any of these any more. What we kept is history now.');
} else if (forgotten.length > 0) {
  console.error(`Testnet does not know these: ${forgotten.join(', ')}`);
  process.exitCode = 1;
} else if (!process.argv.includes('--check')) {
  const readAt = new Date().toISOString();
  await writeFile(FILE, `${JSON.stringify({ readAt, receipts }, undefined, 2)}\n`);
  console.log(`\n${receipts.length} receipts in evidence/receipts.json`);
} else {
  const { receipts: kept }: { receipts: Receipt[] } = JSON.parse(await readFile(FILE, 'utf8'));
  const wrong = receipts.filter((receipt) => {
    const before = kept.find(({ transaction }) => transaction === receipt.transaction);
    // The network forgets after a week what a contract has answered. What it still says has to fit.
    return !before || !Object.entries(receipt).every(([name, value]) => same(before, name, value));
  });
  for (const { transaction } of wrong) console.error(`Not what we kept: ${transaction}`);
  console.log(`\n${receipts.length - wrong.length} of ${receipts.length} are as we kept them`);
  if (wrong.length > 0) process.exitCode = 1;
}

function same(before: Receipt, name: string, value: unknown): boolean {
  return JSON.stringify(before[name as keyof Receipt]) === JSON.stringify(value);
}
