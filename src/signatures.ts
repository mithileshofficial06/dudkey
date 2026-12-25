/** Collects the signatures under a transaction when somebody else holds the keys. */

import { Keypair, Transaction, TransactionBuilder } from '@stellar/stellar-sdk';
import { type Signer, needs, workingSigners } from './find.ts';
import { type AccountEntry, toHex } from './network.ts';

export class Signatures {
  readonly transaction: Transaction;
  /** Whoever counts for the account. Some of them sign without a key, see `Signer`. */
  readonly signers: Signer[];
  /** How much the signatures have to weigh together. */
  readonly need: number;
  /** Whoever has signed so far. */
  readonly signed: Signer[] = [];

  constructor(transaction: Transaction, account: AccountEntry) {
    this.transaction = transaction;
    this.signers = workingSigners(account);
    this.need = needs(account, transaction);
  }

  get weight(): number {
    return this.signed.reduce((sum, { weight }) => sum + weight, 0);
  }

  get enough(): boolean {
    return this.weight >= this.need;
  }

  /** What a wallet gets to see, in the form that all of them read. */
  toXdr(): string {
    return this.transaction.toXdr();
  }

  /**
   * Takes the signatures that count out of what a wallet gave back. Nothing else of
   * it is used. The network refuses a transaction with more signatures than it needs.
   */
  take(xdr: string): void {
    const { networkPassphrase } = this.transaction;
    const hash = this.transaction.hash();
    const given = read(xdr, networkPassphrase);
    if (toHex(given.hash()) !== toHex(hash)) throw new Error('That is a different transaction');
    let added = 0;
    for (const signature of given.signatures) {
      if (this.enough) break;
      const signer = this.signers.find(
        ({ key, kind }) =>
          kind === 'key' &&
          key.startsWith('G') &&
          Keypair.fromPublicKey(key).verify(hash, signature.signature),
      );
      if (!signer || this.signed.includes(signer)) continue;
      this.transaction.signatures.push(signature);
      this.signed.push(signer);
      added++;
    }
    if (added === 0) throw new Error('No signature on it counts here');
  }
}

function read(xdr: string, passphrase: string): Transaction {
  let given;
  try {
    given = TransactionBuilder.fromXdr(xdr.trim(), passphrase);
  } catch (cause) {
    throw new Error('That is not a transaction', { cause });
  }
  if (given instanceof Transaction) return given;
  throw new Error('That is a different transaction');
}
