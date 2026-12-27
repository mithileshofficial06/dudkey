/**
 * Locks the issuer of a token for good.
 *
 * The usual way is to turn the issuer's keys off. What was signed before then
 * goes on working: an allowance, an open offer. And the old key may have been
 * copied, so whatever is cleaned up can come back before the lock.
 *
 * The seal therefore swaps the lock first. One transaction turns every old key
 * off and a new one on that has never been anywhere else. Somebody may have let
 * in a key of their own right before that, so the new key throws out whoever is
 * left. Only when it is alone does it clean up, put money behind the promise,
 * and turn itself off too.
 */

import { Asset, type Keypair, Operation, StrKey, type xdr } from '@stellar/stellar-sdk';
import { fromUnits, pretty } from './amount.ts';
import {
  type Findings,
  HALF_XLM,
  type Signer,
  type Way,
  belongings,
  find,
  inWords,
  supplyOf,
  tiedUp,
} from './find.ts';
import type { Answer, Net, Party } from './network.ts';
import { type Terms, isWiped, openPot, readPots, stands } from './pot.ts';
import { approve, deployContract, issuerOf, parseToken } from './token.ts';
import { whyNot } from './warranty.ts';

/** Covers the fees of everything before the lock, and then some. */
const FEES = 10_000_000n;
/** Covers the fee of the last transaction. */
const LAST_FEE = 1_000_000n;
/** What a transaction has room for. */
const OPERATIONS_AT_ONCE = 100;
/** How many offers fit beside the keys. The new key cancels the rest, so the old ones sign once. */
const OFFERS_AT_FIRST = 70;
/** How often the new key throws somebody out before it gives up. */
const ROUNDS = 5;

/** What the issuer can end by itself. */
export type Leftover = Exclude<Way, { way: 'admin' | 'reopen' }>;

export type Step =
  | { step: 'find'; ways: Way[]; complete: boolean }
  | { step: 'swap'; closed: Leftover[]; answer: Answer }
  /** Signers are in `closed` only if somebody has let them in right before the swap. */
  | { step: 'clean'; closed: Leftover[]; answers: Answer[] }
  | { step: 'pot'; most: bigint; answer: Answer }
  | { step: 'lock'; returned: bigint; answer: Answer }
  /** Comes last, and only if no way was left. Whether we could look everywhere is in there. */
  | { step: 'check'; findings: Findings };

/** Without `most` the promise is: never more than what we count once the old keys are off. */
export type Bet = Pick<Terms, 'xlm' | 'ends'> & Partial<Pick<Terms, 'most'>>;

export interface SealOptions {
  /** Keys that can sign for the issuer now. */
  keys: Keypair[];
  /** Has others sign for the issuer, such as a wallet. They are needed once, for the swap. */
  ask?: Party['ask'];
  /** The new key. Keep it until the lock is done: without it nobody can finish. */
  fresh: Keypair;
  /** Where the money goes: spare XLM now, and the pot if nobody wins it. */
  refundTo: string;
  /**
   * The deposit. The issuer pays it, so it must hold enough XLM. Where the count may miss
   * something, `most` is needed. Without it the seal stops if more were made meanwhile than the
   * offers and allowances of before explain. Whoever goes on after an interruption asks for the
   * same.
   */
  pot?: Bet;
  /** Addresses that may have an allowance older than the network remembers. */
  spenders?: string[];
}

/**
 * Whether the new key is in place already, so that it can do the rest without the old ones. It may
 * not be alone: somebody may have let in others at the same time.
 */
export const isSwapped = (signers: Signer[], fresh: string): boolean =>
  signers.some(({ key }) => key === fresh);

/** Nobody can sign for the issuer any more, so there is nothing left to do. */
export class LockedAlready extends Error {
  constructor() {
    super('This issuer is locked already');
  }
}

/** Runs the steps one by one, and stops with an error if one is refused. */
export async function* seal(net: Net, token: Asset, options: SealOptions): AsyncGenerator<Step> {
  if (net.network.name !== 'testnet') {
    throw new Error('The seal works on testnet only, until somebody has audited it');
  }
  const issuer = issuerOf(token);
  const { fresh, refundTo, spenders = [] } = options;
  const before: Party = { address: issuer, keys: options.keys, ask: options.ask };
  const after: Party = { address: issuer, keys: [fresh] };

  const found = await find(net, token, spenders);
  yield { step: 'find', ways: found.ways, complete: found.complete };
  mustBeOurs(found.ways);
  const sign = found.ways.find((way) => way.way === 'sign');
  if (!sign) throw new LockedAlready();
  await canReceive(net, issuer, refundTo);

  // After an interrupted run the new key is in place, and the pot may be there too.
  const resumed = isSwapped(sign.signers, fresh.publicKey());
  if (!resumed) await ownsNothing(net, issuer);
  let { pot } = options;
  let expected: bigint | undefined;
  if (pot) {
    if (await isWiped(net))
      throw new Error('The pot contract is gone. After a reset of testnet, deploy it again');
    const now = await net.now();
    if (pot.ends <= now.time) throw new Error('A pot has to stay for a while');
    if (resumed && (await isFilled(net, token, { ...pot, refundTo }, now))) pot = undefined;
  }
  if (pot) {
    if (pot.most !== undefined) await promise(net, token, pot.most);
    else if (found.hasContract && !found.young)
      throw new Error('Contracts may own more than anybody counts. Say how many units there are');
    await canPay(net, issuer, found.ways, pot.xlm);
    if (pot.most === undefined) expected = await mostExpected(net, token, found.ways);
  }

  if (!resumed) {
    const offers = found.ways.filter((way) => way.way === 'offer').slice(0, OFFERS_AT_FIRST);
    const answer = await net.send(before, [
      ...offers.map(cancel(token)),
      ...turnOff(issuer, sign.signers, [
        Operation.setOptions({ signer: { ed25519PublicKey: fresh.publicKey(), weight: 1 } }),
      ]),
    ]);
    yield { step: 'swap', closed: offers, answer: mustWork('swap', answer) };
  }

  const { left, thrownOut, answers } = await standAlone(net, token, after, spenders);
  // From here on nobody else can sign. What was found now is all there is.
  const { ways, hasContract } = left;
  const allowances = ways.filter((way) => way.way === 'allowance');
  for (const { spender } of allowances) {
    const nothing = approve(net, token, issuer, spender, 0n, 0);
    answers.push(mustWork('clean', await net.call(after, nothing)));
  }
  const offers = ways.filter((way) => way.way === 'offer');
  for (let first = 0; first < offers.length; first += OPERATIONS_AT_ONCE) {
    const some = offers.slice(first, first + OPERATIONS_AT_ONCE);
    answers.push(mustWork('clean', await net.send(after, some.map(cancel(token)))));
  }
  yield { step: 'clean', closed: [...thrownOut, ...allowances, ...offers], answers };

  if (pot) {
    if (expected !== undefined) await nobodyMadeMore(net, token, expected);
    // The last thing this key signs is a reward for anyone who can use it again.
    const terms = { ...pot, funder: issuer, refundTo };
    yield { step: 'pot', ...(await fillPot(net, token, after, terms, hasContract)) };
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

  yield { step: 'check', findings: await lookAgain(net, token, spenders) };
}

/**
 * Leaves the new key alone with the issuer. The swap turned off the keys that we knew of. Whoever
 * had a copy of one may have let in another right before it, and that one still counts.
 *
 * Returns what is open once nobody else can sign. After that nobody can add anything.
 */
async function standAlone(net: Net, token: Asset, after: Party, spenders: string[]) {
  const issuer = issuerOf(token);
  const fresh = after.keys[0]!.publicKey();
  const thrownOut: Leftover[] = [];
  const answers: Answer[] = [];
  for (;;) {
    const left = await find(net, token, spenders);
    mustBeOurs(left.ways);
    const sign = left.ways.find((way) => way.way === 'sign');
    if (!sign || !isSwapped(sign.signers, fresh)) {
      throw new Error('The new key does not count any more. Somebody with an old key was faster');
    }
    const signers = sign.signers.filter(({ key }) => key !== fresh);
    if (signers.length === 0) return { left, thrownOut, answers };
    if (answers.length === ROUNDS) {
      throw new Error('Somebody keeps adding keys to the issuer, so the seal has stopped');
    }
    answers.push(mustWork('clean', await net.send(after, turnOff(issuer, signers))));
    thrownOut.push({ ...sign, signers });
  }
}

/** Stops if the issuer could sign for all it wants, and more could be made all the same. */
function mustBeOurs(ways: Way[]): void {
  const other = ways.find(({ way }) => way === 'admin' || way === 'reopen');
  if (other) throw new Error(`The issuer alone cannot seal this: ${inWords(other)}`);
}

/** The issuer is locked by now. Whatever goes wrong here must not sound as if it was not. */
async function lookAgain(net: Net, token: Asset, spenders: string[]): Promise<Findings> {
  const left = await find(net, token, spenders).catch((cause: Error) => {
    const why = `The issuer is locked. Only the last look did not work: ${cause.message}`;
    throw new Error(why, { cause });
  });
  if (left.ways.length === 0) return left;
  const words = left.ways.map(inWords).join(', ');
  throw new Error(`The issuer is locked, but more can still be made: ${words}`);
}

/** Puts money behind the promise. `most` is counted at the last moment if it is not given. */
export async function fillPot(
  net: Net,
  token: Asset,
  payer: Party,
  terms: Omit<Terms, 'most'> & Partial<Pick<Terms, 'most'>>,
  hasContract: boolean,
): Promise<{ most: bigint; answer: Answer }> {
  // The pot looks at the token through the token's own contract.
  if (!hasContract) mustWork('contract', await net.call(payer, deployContract(token)));
  const most = await promise(net, token, terms.most);
  const open = openPot(net, token, { ...terms, most });
  return { most, answer: mustWork('pot', await net.call(payer, open)) };
}

/** How many units there can be once the old keys are off, if nobody uses one until then. */
async function mostExpected(net: Net, token: Asset, ways: Way[]): Promise<bigint> {
  const counted = await supplyOf(net, token, await net.ledger());
  const open = ways.flatMap((way) =>
    way.way === 'offer' || way.way === 'allowance' ? [way.amount] : [],
  );
  return open.reduce((sum, amount) => sum + amount, counted);
}

/**
 * Stops if somebody with an old key made units for themselves right before the swap. The promise
 * would count them in, and nobody would hear of it.
 */
async function nobodyMadeMore(net: Net, token: Asset, expected: bigint): Promise<void> {
  const counted = await supplyOf(net, token, await net.ledger());
  if (counted <= expected) return;
  throw new Error(
    `There are ${pretty(counted)} now. Somebody made more with an old key right before it was ` +
      'turned off. Look who has them before you promise anything',
  );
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
  // The first transaction is paid for before anything is free.
  const needed = [tiedUp(account) + FEES, xlm + FEES + reserve];
  return needed.reduce((a, b) => (a > b ? a : b)) - BigInt(account.balance);
}

async function read(net: Net, address: string) {
  const account = await net.account(address);
  if (!account) throw new Error(`There is no account ${address}`);
  return account;
}

/**
 * Whether an interrupted run has filled the pot already. One that says less than what is asked
 * for now stops the seal, because once the last key is off nobody could change it.
 */
async function isFilled(
  net: Net,
  token: Asset,
  asked: Bet & Pick<Terms, 'refundTo'>,
  now: { ledger: number; time: number },
): Promise<boolean> {
  const issuer = issuerOf(token);
  const pots = await readPots(net, token);
  const own = pots.filter((pot) => pot.funder === issuer && stands(pot, now.time));
  if (own.length === 0) return false;
  const supply = asked.most ?? (await supplyOf(net, token, now.ledger));
  const asGood = ({ refundTo, xlm, ends, most }: Terms) =>
    refundTo === asked.refundTo &&
    xlm >= asked.xlm &&
    ends >= asked.ends &&
    (asked.most === undefined ? most >= supply : most === asked.most);
  if (own.some(asGood)) return true;
  const { xlm, ends, most, refundTo } = own.at(-1)!;
  throw new Error(
    `There is a pot already, and it says something else: ${pretty(xlm)} XLM until ` +
      `${new Date(ends * 1000).toISOString()}, never more than ${pretty(most)}, back to ` +
      `${refundTo}. To finish the lock, ask for the same`,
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

/** Turns signers off, and the issuer's own key with them. `meanwhile` comes in between. */
function turnOff(issuer: string, signers: Signer[], meanwhile: xdr.Operation[] = []) {
  return [
    ...signers.filter(({ key }) => key !== issuer).map(({ key }) => remove(key)),
    ...meanwhile,
    Operation.setOptions({ masterWeight: 0, lowThreshold: 1, medThreshold: 1, highThreshold: 1 }),
  ];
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
  if (answer.ok) return answer;
  const words = whyNot(answer);
  throw new Error(words === answer.said ? `${what}: ${words}` : words);
}
