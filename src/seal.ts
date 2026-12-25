/**
 * Locks the issuer of a token for good.
 *
 * The usual way is to turn the issuer's keys off. What was signed before then
 * goes on working: an allowance, an open offer. And the old key may have been
 * copied, so whatever is cleaned up can come back before the lock.
 *
 * The seal therefore swaps the lock first. One transaction turns every old key
 * off and a new one on that has never been anywhere else. Then it cleans up,
 * lets the new key put money behind the promise, and turns that key off too.
 */

import { Asset, type Keypair, Operation, StrKey, type xdr } from '@stellar/stellar-sdk';
import { fromUnits, pretty } from './amount.ts';
import { HALF_XLM, type Way, belongings, find, inWords, supplyOf, tiedUp } from './find.ts';
import type { Answer, Net, Party } from './network.ts';
import { type Terms, isWiped, openPot, readPots } from './pot.ts';
import { approve, deployContract, issuerOf, parseToken } from './token.ts';

/** Covers the fees of everything before the lock, and then some. */
const FEES = 10_000_000n;
/** Covers the fee of the last transaction. */
const LAST_FEE = 1_000_000n;
/** A transaction holds 100 operations. Some are needed for the keys. */
const OFFERS_AT_ONCE = 70;

export type Step =
  | { step: 'find'; ways: Way[]; complete: boolean }
  | { step: 'swap'; closed: Way[]; answer: Answer }
  | { step: 'clean'; closed: Way[]; answers: Answer[] }
  | { step: 'pot'; most: bigint; answer: Answer }
  | { step: 'lock'; returned: bigint; answer: Answer }
  | { step: 'check'; ways: Way[] };

export interface SealOptions {
  /** Keys that can sign for the issuer now. */
  keys: Keypair[];
  /** Has others sign for the issuer, such as a wallet. They are needed for the swap only. */
  ask?: Party['ask'];
  /** The new key. Keep it until the lock is done: without it nobody can finish. */
  fresh: Keypair;
  /** Where the money goes: spare XLM now, and the pot if nobody wins it. */
  refundTo: string;
  /**
   * The deposit. The issuer pays it, so it must hold enough XLM. Without `most`
   * the promise is: never more than what we count once the old keys are off. Where
   * the count may miss something, `most` is needed.
   */
  pot?: Pick<Terms, 'xlm' | 'ends'> & Partial<Pick<Terms, 'most'>>;
  /** Addresses that may have an allowance older than the network remembers. */
  spenders?: string[];
}

/** Runs the steps one by one, and stops with an error if one is refused. */
export async function* seal(net: Net, token: Asset, options: SealOptions): AsyncGenerator<Step> {
  const issuer = issuerOf(token);
  const { fresh, refundTo, spenders = [] } = options;
  const before: Party = { address: issuer, keys: options.keys, ask: options.ask };
  const after: Party = { address: issuer, keys: [fresh] };

  const found = await find(net, token, spenders);
  yield { step: 'find', ways: found.ways, complete: found.complete };
  const strangers = found.ways.find(({ way }) => way === 'admin' || way === 'reopen');
  if (strangers) throw new Error(`The issuer alone cannot seal this: ${inWords(strangers)}`);
  const sign = found.ways.find((way) => way.way === 'sign');
  if (!sign) throw new Error('This issuer is locked already');
  await canReceive(net, issuer, refundTo);

  // After an interrupted run the new key is in place, and the pot may be there too.
  const resumed = sign.signers.every(({ key }) => key === fresh.publicKey());
  if (!resumed) await ownsNothing(net, issuer);
  let { pot } = options;
  if (pot && (await isWiped(net)))
    throw new Error('The pot contract is gone. After a reset of testnet, deploy it again');
  if (pot && resumed && (await isOpen(net, token, { ...pot, refundTo }))) pot = undefined;
  if (pot) {
    if (pot.ends <= Date.now() / 1000) throw new Error('A pot has to stay for a while');
    if (pot.most !== undefined) await promise(net, token, pot.most);
    else if (found.hasContract && !found.young)
      throw new Error('Contracts may own more than anybody counts. Say how many units there are');
    await canPay(net, issuer, found.ways, pot.xlm);
  }

  if (!resumed) {
    const offers = found.ways.filter((way) => way.way === 'offer');
    while (offers.length > OFFERS_AT_ONCE) {
      const batch = offers.splice(0, OFFERS_AT_ONCE);
      mustWork('cancel offers', await net.send(before, batch.map(cancel(token))));
    }
    const answer = await net.send(before, [
      ...offers.map(cancel(token)),
      ...sign.signers.filter(({ key }) => key !== issuer).map(({ key }) => remove(key)),
      Operation.setOptions({ signer: { ed25519PublicKey: fresh.publicKey(), weight: 1 } }),
      Operation.setOptions({ masterWeight: 0, lowThreshold: 1, medThreshold: 1, highThreshold: 1 }),
    ]);
    yield { step: 'swap', closed: offers, answer: mustWork('swap', answer) };
  }

  // From here on nobody else can sign. What is found now is all there is.
  const { ways, hasContract } = await find(net, token, spenders);
  const allowances = ways.filter((way) => way.way === 'allowance');
  const answers: Answer[] = [];
  for (const { spender } of allowances) {
    const nothing = approve(net, token, issuer, spender, 0n, 0);
    answers.push(mustWork('clean', await net.call(after, nothing)));
  }
  const offers = ways.filter((way) => way.way === 'offer');
  if (offers.length > 0) {
    answers.push(mustWork('clean', await net.send(after, offers.map(cancel(token)))));
  }
  yield { step: 'clean', closed: [...allowances, ...offers], answers };

  if (pot) {
    // The pot looks at the token through the token's own contract.
    if (!hasContract) mustWork('contract', await net.call(after, deployContract(token)));
    // The last thing this key signs is a reward for anyone who can use it again.
    const most = await promise(net, token, pot.most);
    const terms = { ...pot, most, funder: issuer, refundTo };
    const answer = mustWork('pot', await net.call(after, openPot(net, token, terms)));
    yield { step: 'pot', most, answer };
  }

  // Signatures are checked before anything happens, so the key can turn itself
  // off and still send the spare XLM home in the same transaction.
  const account = await read(net, issuer);
  const spare = BigInt(account.balance) - (tiedUp(account) - HALF_XLM) - LAST_FEE;
  const lock = [remove(fresh.publicKey())];
  if (spare > 0n) {
    const amount = fromUnits(spare);
    lock.push(Operation.payment({ destination: refundTo, asset: Asset.native(), amount }));
  }
  const answer = mustWork('lock', await net.send(after, lock));
  yield { step: 'lock', returned: spare > 0n ? spare : 0n, answer };

  const left = await find(net, token, spenders);
  yield { step: 'check', ways: left.ways };
  if (left.ways.length > 0) throw new Error(`Still open: ${left.ways.map(inWords).join(', ')}`);
}

/** What the pot will say. Whoever promises less than there is loses the money at once. */
async function promise(net: Net, token: Asset, most?: bigint): Promise<bigint> {
  const counted = await supplyOf(net, token, await net.ledger());
  if (most === undefined) return counted;
  if (most >= counted) return most;
  throw new Error(`There are ${pretty(counted)} already, more than the promised ${pretty(most)}`);
}

/** Stops before anything has changed, if there is not enough XLM to finish. */
export async function canPay(net: Net, issuer: string, ways: Way[], xlm: bigint): Promise<void> {
  const missing = await missingXlm(net, issuer, ways, xlm);
  if (missing <= 0n) return;
  throw new Error(`The issuer needs ${fromUnits(missing)} more XLM for the pot and the fees`);
}

/** Stops before anything has changed, if the lock would shut in more than the issuer itself. */
export async function ownsNothing(net: Net, issuer: string): Promise<void> {
  const things = (await belongings(net, issuer)).join(', ');
  if (things) throw new Error(`Send away what the issuer owns, or it is stuck for good: ${things}`);
}

/** Stops before anything has changed, if the money has no good place to go back to. */
export async function canReceive(net: Net, issuer: string, refundTo: string): Promise<void> {
  if (refundTo === issuer) throw new Error('A locked issuer could never use what it gets back');
  if (!(await net.account(refundTo))) throw new Error(`There is no account ${refundTo}`);
}

/** How much more XLM the issuer needs for a pot of `xlm`. Below zero, it has some to spare. */
export async function missingXlm(
  net: Net,
  issuer: string,
  ways: Way[],
  xlm: bigint,
): Promise<bigint> {
  if (xlm <= 0n) throw new Error('A pot needs some XLM');
  const account = await read(net, issuer);
  // Each offer and each signer that goes sets half an XLM free. The new key needs one half.
  const going = ways.reduce((count, way) => {
    if (way.way === 'offer') return count + 1;
    if (way.way !== 'sign') return count;
    return count + way.signers.filter(({ key }) => key !== issuer).length;
  }, 0);
  const reserve = tiedUp(account) + BigInt(1 - going) * HALF_XLM;
  return xlm + FEES + reserve - BigInt(account.balance);
}

async function read(net: Net, address: string) {
  const account = await net.account(address);
  if (!account) throw new Error(`There is no account ${address}`);
  return account;
}

async function isOpen(net: Net, token: Asset, terms: Pick<Terms, 'xlm' | 'refundTo'>) {
  return (await readPots(net, token)).some(
    ({ state, funder, refundTo, xlm }) =>
      state === 'open' &&
      funder === issuerOf(token) &&
      refundTo === terms.refundTo &&
      xlm === terms.xlm,
  );
}

function cancel(token: Asset) {
  return ({ id, wants, price }: Way & { way: 'offer' }): xdr.Operation =>
    Operation.manageSellOffer({
      selling: token,
      buying: wants === 'XLM' ? Asset.native() : parseToken(wants),
      amount: '0',
      price,
      offerId: id,
    });
}

/** Takes a signer away, whatever kind it is. */
function remove(key: string): xdr.Operation {
  const weight = 0;
  switch (key[0]) {
    case 'T':
      return Operation.setOptions({ signer: { preAuthTx: StrKey.decodePreAuthTx(key), weight } });
    case 'X':
      return Operation.setOptions({ signer: { sha256Hash: StrKey.decodeSha256Hash(key), weight } });
    case 'P':
      return Operation.setOptions({ signer: { ed25519SignedPayload: key, weight } });
    default:
      return Operation.setOptions({ signer: { ed25519PublicKey: key, weight } });
  }
}

function mustWork(what: string, answer: Answer): Answer {
  if (!answer.ok) throw new Error(`${what}: ${answer.said}`);
  return answer;
}
