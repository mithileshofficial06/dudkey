/**
 * Puts the pot contract on testnet and writes down where it is.
 *
 * The contract has no owner, so the key that deploys it is made on the spot and
 * forgotten afterwards.
 */

import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { Keypair } from '@stellar/stellar-sdk';
import { Net, TESTNET, own } from '../src/network.ts';
import { deployPot } from '../src/pot.ts';

const net = new Net(TESTNET);
const wasm = await readFile(new URL('../artifacts/dudkey_pot.wasm', import.meta.url));
const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

const deployer = own(Keypair.random());
await net.fund(deployer.address);
const { pot, upload, created } = await deployPot(net, deployer, wasm);

const wasmHash = sha256(wasm);
const onLedger = await net.server.getContractWasmByContractId(pot);
if (sha256(onLedger) !== wasmHash) throw new Error('not the same code');

const record = {
  pot,
  wasmHash,
  uploadTx: upload.hash,
  createTx: created.hash,
  deployedAt: new Date().toISOString(),
};
await writeFile(
  new URL('../deployments/testnet.json', import.meta.url),
  `${JSON.stringify(record, null, 2)}\n`,
);
console.log(record);
