/** Classic tokens, their contracts and the accounts that issue them. */

import { Asset, Operation, StrKey, xdr } from '@stellar/stellar-sdk';
import { type Net, invoke, val } from './network.ts';

/** Reads "CODE:ISSUER", or "CODE-ISSUER" as explorers write it. */
export function parseToken(text: string): Asset {
  const [, code, issuer] =
    /^\s*([a-zA-Z0-9]{1,12})[:-](G[A-Z2-7]{55})(?:-[12])?\s*$/.exec(text) ?? [];
  if (!code || !issuer) {
    throw new Error('A token is written CODE:ISSUER, for example USDC:GA5Z...KZVN');
  }
  if (!StrKey.isValidEd25519PublicKey(issuer)) {
    throw new Error('One of the letters in this issuer is wrong');
  }
  return new Asset(code, issuer);
}

/** An account or a contract. Both can hold an allowance. */
export function parseAddress(text: string): string {
  const address = text.trim();
  if (StrKey.isValidEd25519PublicKey(address) || StrKey.isValidContract(address)) return address;
  throw new Error(`Not an address: ${address || 'nothing'}`);
}

/** The account that issues a token. */
export function issuerOf(token: Asset): string {
  const issuer = token.getIssuer();
  if (!issuer) throw new Error('XLM has no issuer');
  return issuer;
}

/** An address by its ends, the way people compare them. */
export const shorten = (address: string) => `${address.slice(0, 4)}...${address.slice(-4)}`;

export function contractOf(net: Net, token: Asset): string {
  return token.contractId(net.network.passphrase);
}

/** Every classic token has a contract waiting. Anybody may put it on the ledger. */
export function deployContract(token: Asset): xdr.Operation {
  return Operation.createStellarAssetContract({ asset: token });
}

/** Lets `spender` take up to `amount` units from `from`. From an issuer, those are new units. */
export function approve(
  net: Net,
  token: Asset,
  from: string,
  spender: string,
  amount: bigint,
  until: number,
): xdr.Operation {
  return invoke(
    contractOf(net, token),
    'approve',
    val.address(from),
    val.address(spender),
    val.i128(amount),
    val.u32(until),
  );
}

export function transferFrom(
  net: Net,
  token: Asset,
  spender: string,
  from: string,
  to: string,
  amount: bigint,
): xdr.Operation {
  return invoke(
    contractOf(net, token),
    'transfer_from',
    val.address(spender),
    val.address(from),
    val.address(to),
    val.i128(amount),
  );
}
