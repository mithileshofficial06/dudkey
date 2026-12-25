/**
 * Test tokens that come with the leftovers real tokens have. Testnet only.
 *
 * A token is like a motel room, and its issuer like the lock on the door. Over
 * the years keys were handed out: to a colleague, to a partner, to a machine in
 * the hall that sells on its own. The question is who can still get in.
 */

import {
  Asset,
  AuthClawbackEnabledFlag,
  AuthRevocableFlag,
  Keypair,
  Operation,
  type xdr,
} from '@stellar/stellar-sdk';
import { fromUnits, toUnits } from './amount.ts';
import { type Answer, type Net, type Party, type Prepared, invoke, own, val } from './network.ts';
import { approve, contractOf, deployContract, issuerOf } from './token.ts';

/** Everything that was made of the token before its lock. */
export const SUPPLY = toUnits('1000000');
/** What the partner may still make, and what the machine still sells. */
const ALLOWED = toUnits('1000000');
export const ON_SALE = '5000';
const PRICE = '0.01';

const LEDGERS_IN_A_DAY = 17_280;

export interface Room {
  token: Asset;
  /** The issuer's own key. */
  master: Keypair;
  /** A second key, added for a colleague. */
  coSigner: Keypair;
  /** An old partner who may still make units. */
  partner: Keypair;
  /** Owns the whole supply. */
  holder: Keypair;
  /** Other people who have units. */
  others?: string[];
  /** A payment of new units that the master key signed long before the lock. */
  signedBefore: Prepared;
}

/** Hears about each transaction as it lands. */
export type Tell = (what: string, answer: Answer) => void;

/** Makes a token and hands out keys, the way it happens over the years. */
export async function furnish(
  net: Net,
  payer: Party,
  code: string,
  tell: Tell = () => {},
): Promise<Room> {
  const made = await makeToken(net, payer, code, tell);
  return { ...made, signedBefore: await letPartnerIn(net, payer, made, tell) };
}

/**
 * A token with a second signer and an offer, and its contract. The two transactions do not
 * need each other, so with a `deployer` of its own the second one is as early as the first.
 */
export async function makeToken(
  net: Net,
  payer: Party,
  code: string,
  tell: Tell = () => {},
  deployer = payer,
): Promise<Omit<Room, 'signedBefore'>> {
  const done = (what: string, answer: Answer) => tell(what, must(what, answer));
  const [master, coSigner, partner, holder] = [1, 2, 3, 4].map(() => Keypair.random()) as Four;
  const issuer = master.publicKey();
  const token = new Asset(code, issuer);
  const create = (key: Keypair, xlm: string) =>
    Operation.createAccount({ destination: key.publicKey(), startingBalance: xlm });

  const operations = [
    create(master, '150'),
    create(partner, '10'),
    create(holder, '10'),
    Operation.setOptions({
      source: issuer,
      setFlags: AuthRevocableFlag | AuthClawbackEnabledFlag,
    }),
    Operation.changeTrust({ source: holder.publicKey(), asset: token }),
    Operation.payment({
      source: issuer,
      destination: holder.publicKey(),
      asset: token,
      amount: '1000000',
    }),
    Operation.setOptions({
      source: issuer,
      signer: { ed25519PublicKey: coSigner.publicKey(), weight: 1 },
    }),
    Operation.manageSellOffer({
      source: issuer,
      selling: token,
      buying: Asset.native(),
      amount: ON_SALE,
      price: PRICE,
    }),
  ];
  const making = net.send(payer, operations, [master, holder]);
  const deploying = net.call(deployer, deployContract(token));
  // Whoever waits for the first one hears of the second one's trouble later.
  deploying.catch(() => {});
  done('token, signer, offer', await making);
  done('token contract', await deploying);
  return { token, master, coSigner, partner, holder };
}

/** Lets a partner make some, and signs a payment of new units that nobody sends for now. */
export async function letPartnerIn(
  net: Net,
  payer: Party,
  { token, master, partner, holder }: Omit<Room, 'signedBefore'>,
  tell: Tell = () => {},
): Promise<Prepared> {
  const issuer = master.publicKey();
  const until = (await net.ledger()) + LEDGERS_IN_A_DAY;
  const allow = approve(net, token, issuer, partner.publicKey(), ALLOWED, until);
  tell('allowance', must('allowance', await net.call(own(master), allow)));

  const payment = invoke(
    contractOf(net, token),
    'transfer',
    val.address(issuer),
    val.address(holder.publicKey()),
    val.i128(1n),
  );
  const trial = await net.prepare(payer.address, payment);
  return net.sign(trial, [own(master)], LEDGERS_IN_A_DAY);
}

type Four = [Keypair, Keypair, Keypair, Keypair];

/** A token without leftovers. It was made, handed out and locked in one transaction. */
export async function lockFromTheStart(net: Net, payer: Party, code: string) {
  const [master, holder] = [Keypair.random(), Keypair.random()];
  const issuer = master.publicKey();
  const token = new Asset(code, issuer);
  const [owner, amount] = [holder.publicKey(), fromUnits(SUPPLY)];
  const operations = [
    Operation.createAccount({ destination: issuer, startingBalance: '2' }),
    Operation.createAccount({ destination: owner, startingBalance: '10' }),
    Operation.changeTrust({ source: owner, asset: token }),
    Operation.payment({ source: issuer, destination: owner, asset: token, amount }),
    Operation.setOptions({ source: issuer, masterWeight: 0 }),
  ];
  const lock = must('a lock from the start', await net.send(payer, operations, [master, holder]));
  return { token, holder, lock };
}

/** The usual way: take the other signers away and turn the master key off. */
export function lockByTheBook(net: Net, room: Room): Promise<Answer> {
  const operations: xdr.Operation[] = [
    Operation.setOptions({ signer: { ed25519PublicKey: room.coSigner.publicKey(), weight: 0 } }),
    Operation.setOptions({ masterWeight: 0 }),
  ];
  return net.send({ address: issuerOf(room.token), keys: [room.master] }, operations);
}

/** Accounts with some XLM, to try things from. */
export async function crowd(net: Net, payer: Party, size: number): Promise<Party[]> {
  const people = Array.from({ length: size }, () => own(Keypair.random()));
  const operations = people.map(({ address }) =>
    Operation.createAccount({ destination: address, startingBalance: '100' }),
  );
  must('crowd', await net.send(payer, operations));
  return people;
}

export function must(what: string, answer: Answer): Answer {
  if (!answer.ok) throw new Error(`${what}: ${answer.said}`);
  return answer;
}
