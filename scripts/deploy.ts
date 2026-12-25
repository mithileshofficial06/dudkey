/**
 * Puts the contracts on testnet and writes down where they are.
 *
 *   node scripts/deploy.ts        both
 *   node scripts/deploy.ts desk   the desk alone, for the pot contract that is there
 *
 * They have no owner, so the key that deploys them is made on the spot and forgotten
 * afterwards.
 */

import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { Keypair } from '@stellar/stellar-sdk';
import { WAIT, deployDesk } from '../src/desk.ts';
import { Net, TESTNET, own } from '../src/network.ts';
import { deployPot } from '../src/pot.ts';

const net = new Net(TESTNET);
const deployer = own(Keypair.random());
await net.fund(deployer.address);

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

async function put(name: string, by: (code: Uint8Array) => ReturnType<typeof deployPot>) {
  const code = await readFile(new URL(`../artifacts/dudkey_${name}.wasm`, import.meta.url));
  const { contract, upload, created } = await by(code);
  const wasmHash = sha256(code);
  const onLedger = await net.server.getContractWasmByContractId(contract);
  if (sha256(onLedger) !== wasmHash) throw new Error('not the same code');
  return {
    contract,
    wasmHash,
    uploadTx: upload.hash,
    createTx: created.hash,
    deployedAt: new Date().toISOString(),
  };
}

const file = new URL('../deployments/testnet.json', import.meta.url);
const record = JSON.parse(await readFile(file, 'utf8'));
if (process.argv[2] !== 'desk') {
  const { contract, ...rest } = await put('pot', (code) => deployPot(net, deployer, code));
  Object.assign(record, { pot: contract, ...rest });
}
const desk = await put('desk', (code) => deployDesk(net, deployer, code));
record.desk = { ...desk, wait: WAIT };
await writeFile(file, `${JSON.stringify(record, null, 2)}\n`);
console.log(record);
