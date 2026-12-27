/** The wallet of the visitor, as a browser extension. It signs, and keeps its key to itself. */

import {
  getNetworkDetails,
  isConnected,
  requestAccess,
  signTransaction,
} from '@stellar/varial-sdk';
import type { Net } from '../../../src/network.ts';

/** The wallet has a window of its own, and it may be behind this one or closed. */
const LOOK = 'Look at your wallet. It may ask whether this page may see your address.';

/**
 * Asks the wallet for an address, once it is there and on the right network. The wallet does not
 * answer before its owner has said yes, so `tell` says what everything waits for.
 */
export async function connect(net: Net, tell: (what: string) => void): Promise<string> {
  const { isConnected: there } = await isConnected();
  if (!there) throw new Error('There is no Varial wallet in this browser, or it is turned off');
  tell(LOOK);
  const { address, error } = await requestAccess();
  if (error || !address)
    throw refusal(error, 'The wallet did not get a yes, so we do not know your address');
  const { networkPassphrase } = await getNetworkDetails();
  if (networkPassphrase !== net.network.passphrase) {
    throw new Error(`The wallet is on another network. Switch it to ${net.network.name}`);
  }
  tell('One moment.');
  return address;
}

/**
 * The address of somebody who pays or gets paid. On testnet a new account gets free test XLM first:
 * without any it is not even there, and no contract can take or give it something.
 */
export async function withMoney(net: Net, tell: (what: string) => void): Promise<string> {
  const address = await connect(net, tell);
  if (await net.account(address)) return address;
  tell('Your account is new on testnet, so it gets free test money first.');
  await net.fund(address);
  tell('One moment.');
  return address;
}

/** What the wallet gives back is not trusted. `Signatures` takes only what it can check. */
export async function sign(net: Net, address: string, xdr: string): Promise<string> {
  const { passphrase } = net.network;
  const answer = await signTransaction(xdr, { networkPassphrase: passphrase, address });
  if (answer.error || !answer.signedTxXdr) throw refusal(answer.error, 'Nothing was signed');
  return answer.signedTxXdr;
}

/** The code for a visitor who said no. They know that already. */
const DECLINED = -4;

/** Everything else in the wallet's own words, such as that it is locked. */
function refusal(error: { code: number; message: string } | undefined, otherwise: string): Error {
  const known = error && error.code !== DECLINED;
  return new Error(known ? error.message.replace(/\.$/, '') : otherwise);
}
