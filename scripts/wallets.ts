/**
 * What two Varial wallets of our own have signed on testnet, by hand and on the published page.
 * It finds everything that carries their signature, also what was refused, reads back what became
 * of it, and keeps that in evidence/wallets.json. These are our tests, and not users.
 *
 *     node scripts/wallets.ts
 */

import { writeFile } from 'node:fs/promises';
import { Keypair, TransactionBuilder } from '@stellar/stellar-sdk';
import { pagesOf } from '../src/horizon.ts';
import { Net, TESTNET } from '../src/network.ts';
import { type Receipt, readReceipt } from '../src/receipt.ts';

const WALLETS = [
  'GAQG2GPINEPJXD4RMOXCWX6JFCIMHYPNG7VSS2KEPFLOMLO3PVT24BA5',
  'GAJFIQW3WXSDG263C7C3M3ZXFVF3YKQ2QPMJAWWJVZSLM43JZNUJ6WE4',
];

interface Signed extends Pick<Receipt, 'time' | 'ok' | 'transaction'> {
  /** What was asked of the contract, or `lock`. */
  what: string;
  token: string;
  by: string;
}

const net = new Net(TESTNET);
const { horizon, passphrase } = net.network;

/** The transactions of an account that the wallet has signed. */
async function signedBy(wallet: string, account: string): Promise<Receipt[]> {
  const key = Keypair.fromPublicKey(wallet);
  const question = `${horizon}/accounts/${account}/transactions?include_failed=true&limit=200`;
  const found: Receipt[] = [];
  for await (const entries of pagesOf<{ hash: string; envelope_xdr: string }>(question)) {
    for (const { hash, envelope_xdr } of entries) {
      const { signatures } = TransactionBuilder.fromXdr(envelope_xdr, passphrase);
      const isTheirs = signatures.some(({ signature }) =>
        key.verify(Buffer.from(hash, 'hex'), signature),
      );
      if (isTheirs) found.push(await readReceipt(net, hash));
    }
  }
  return found;
}

/** Who locks a token signs once: the old keys go off, and a new one goes on that ends itself. */
const whatOf = ({ contract, operations }: Receipt) =>
  contract?.call ?? (operations.includes('set_options') ? 'lock' : operations.join(', '));

const signed = new Map<string, Signed>();
for (const wallet of WALLETS) {
  const own = await signedBy(wallet, wallet);
  // A lock is on the account of the token's issuer, and the wallet was one of its keys.
  for (const about of new Set(own.flatMap(({ token }) => token ?? []))) {
    const theirs = own.filter(({ token }) => token === about);
    for (const receipt of [...theirs, ...(await signedBy(wallet, about.split(':')[1]!))]) {
      const { time, ok, transaction } = receipt;
      const what = whatOf(receipt);
      signed.set(transaction, { what, token: about, by: wallet, time, ok, transaction });
    }
  }
}

const kept = [...signed.values()].sort((a, b) => a.time.localeCompare(b.time));
for (const one of kept) console.log(Object.values(one).slice(0, 5).join('  '));
const file = new URL('../evidence/wallets.json', import.meta.url);
const text = JSON.stringify({ readAt: new Date().toISOString(), signed: kept }, undefined, 2);
await writeFile(file, `${text}\n`);
console.log(`\n${kept.length} transactions in evidence/wallets.json`);
