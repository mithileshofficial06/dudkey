/** Tokens, amounts and the account that issues them. */

import { Asset, Operation, StrKey, xdr } from '@stellar/stellar-sdk';
import { type Net, invoke, val } from './network.ts';

/** One token is ten million units. A unit is the least that can exist. */
const UNITS = 10_000_000n;

/** Reads "CODE:ISSUER", or "CODE-ISSUER" as explorers write it. */
export function parseToken(text: string): Asset {
  const [, code, issuer] =
    /^\s*([a-zA-Z0-9]{1,12})[:-](G[A-Z2-7]{55})(?:-[12])?\s*$/.exec(text) ?? [];
  if (!code || !issuer || !StrKey.isValidEd25519PublicKey(issuer)) {
    throw new Error('A token is written CODE:ISSUER, for example USDC:GA5Z...KZVN');
  }
  return new Asset(code, issuer);
}

/** "12.5" tokens in units. */
export function toUnits(amount: string): bigint {
  const [, whole, part = ''] = /^(\d+)(?:\.(\d{1,7}))?$/.exec(amount.trim()) ?? [];
  if (whole === undefined) throw new Error(`Not an amount: ${amount}`);
  return BigInt(whole) * UNITS + BigInt(part.padEnd(7, '0'));
}

/** Units as a number of tokens, without needless zeros. */
export function fromUnits(units: bigint): string {
  const part = (units % UNITS).toString().padStart(7, '0').replace(/0+$/, '');
  return `${units / UNITS}${part && `.${part}`}`;
}

/** Units the way people write amounts: 1,000,000.5 */
export function pretty(units: bigint): string {
  const [whole = '0', part] = fromUnits(units).split('.');
  return BigInt(whole).toLocaleString('en') + (part ? `.${part}` : '');
}

/** The account that issues a token. */
export function issuerOf(token: Asset): string {
  const issuer = token.getIssuer();
  if (!issuer) throw new Error('XLM has no issuer');
  return issuer;
}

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
