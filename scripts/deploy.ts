/**
 * Puts the pot contract on testnet and writes down where it is.
 *
 * The contract has no owner, so the key that deploys it is made on the spot and
 * forgotten afterwards.
 */

import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { Address, Asset, Keypair, Operation } from '@stellar/stellar-sdk';
import { Net, TESTNET, own, val } from '../src/network.ts';

const net = new Net(TESTNET);
const wasm = await readFile(new URL('../artifacts/dudkey_pot.wasm', import.meta.url));
const wasmHash = createHash('sha256').update(wasm).digest();

const deployer = own(Keypair.random());
await net.fund(deployer.address);

const upload = await net.call(deployer, Operation.uploadContractWasm({ wasm }));
if (!upload.ok) throw new Error(`upload: ${upload.said}`);

const create = await net.call(
  deployer,
  Operation.createCustomContract({
    address: new Address(deployer.address),
    wasmHash,
    constructorArgs: [val.address(Asset.native().contractId(TESTNET.passphrase))],
  }),
);
if (!create.ok) throw new Error(`create: ${create.said}`);

const pot = String(create.value);
const onLedger = createHash('sha256').update(await net.server.getContractWasmByContractId(pot));
if (onLedger.digest('hex') !== wasmHash.toString('hex')) throw new Error('not the same code');

const record = {
  pot,
  wasmHash: wasmHash.toString('hex'),
  uploadTx: upload.hash,
  createTx: create.hash,
  deployedAt: new Date().toISOString(),
};
await writeFile(
  new URL('../deployments/testnet.json', import.meta.url),
  `${JSON.stringify(record, null, 2)}\n`,
);
console.log(record);
