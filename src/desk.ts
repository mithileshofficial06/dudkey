/** The desk: an example of a contract that relies on pots. See contracts/desk. */

import type { Asset, xdr } from '@stellar/stellar-sdk';
import { type Net, type Party, deploy, invoke, val, xlmContract } from './network.ts';
import { potContract } from './pot.ts';
import { contractOf } from './token.ts';

export function deskContract({ network }: Net): string {
  if (network.desk) return network.desk;
  throw new Error('The desk is only on testnet. It is an example.');
}

/** How long the money waits, in seconds. Enough to try it. With real money it should be days. */
export const WAIT = 60;

/** Puts a new desk on the network, for the pot contract that is there. */
export async function deployDesk(net: Net, payer: Party, wasm: Uint8Array) {
  const pots = val.address(potContract(net));
  const deployed = await deploy(
    net,
    payer,
    wasm,
    pots,
    val.address(xlmContract(net)),
    val.u64(WAIT),
  );
  net.network.desk = deployed.contract;
  return deployed;
}

/** Buyers can rely on the pot with the number `pot`. The price is in units of XLM. */
export function offerUnits(
  net: Net,
  token: Asset,
  { seller, pot, units, price }: { seller: string; pot: number; units: bigint; price: bigint },
): xdr.Operation {
  return invoke(
    deskContract(net),
    'offer',
    val.address(seller),
    val.address(contractOf(net, token)),
    val.u32(pot),
    val.i128(units),
    val.i128(price),
  );
}

/** `most` is how many units there are, as far as the buyer knows. */
export const buyUnits = (net: Net, sale: number, buyer: string, most: bigint): xdr.Operation =>
  invoke(deskContract(net), 'buy', val.u32(sale), val.address(buyer), val.i128(most));

/** Returns whether the promise held. Anybody may ask. */
export const settleSale = (net: Net, sale: number): xdr.Operation =>
  invoke(deskContract(net), 'settle', val.u32(sale));
