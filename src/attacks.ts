/** Every way we know to get more out of a token, tried with real transactions. */

import {
  Asset,
  Claimant,
  Keypair,
  LiquidityPoolAsset,
  Operation,
  SorobanDataBuilder,
  getLiquidityPoolId,
  xdr,
} from '@stellar/stellar-sdk';
import {
  type Answer,
  type Net,
  type Party,
  type Prepared,
  Refused,
  invoke,
  own,
  toHex,
  val,
} from './network.ts';
import { type Proof, claimPot } from './pot.ts';
import { ON_SALE, type Room } from './rooms.ts';
import { approve, contractOf, issuerOf, transferFrom } from './token.ts';

export interface Attack {
  id: string;
  by: 'master key' | 'co-signer' | 'old partner' | 'anybody' | 'new key' | 'slipped in';
  what: string;
  /** What to send. `pots` is how many pots the token has. */
  act(net: Net, room: Room, me: Party, pots: number): Action;
  /** Why a sealed token refuses it. A refusal for another reason proves nothing. */
  refusal: RegExp;
  /** It still works on a token that was locked by the book. */
  leaks?: true;
  /** What an open token answers if even that one cannot do it: not a matter of keys. */
  openSays?: RegExp;
  /** Has to wait until the others are done, because it changes the rules for them. */
  last?: true;
}

export type Action =
  | { from?: Party; operations: xdr.Operation[]; keys: Keypair[] }
  | { call: xdr.Operation; signers: Party[] }
  | { signed: Prepared };

const NO_KEY = /bad_auth|signer does not belong/;
/** Nobody but the signers of a classic account can sign for it. */
const NO_SIGNATURE = /no account signatures found/;
const NO_ALLOWANCE = /not enough allowance/;
const NOTHING_PROVED = /contract 110/;
const issuer = (room: Room) => issuerOf(room.token);
const holder = (room: Room) => room.holder.publicKey();
const UNIT = '0.0000001';

/** An operation in the name of the issuer, signed with its old master key. */
function byMaster(
  id: string,
  what: string,
  operations: (room: Room, me: Party) => xdr.Operation[],
  more: Partial<Attack> = {},
): Attack {
  const act: Attack['act'] = (_, room, me) => ({
    operations: operations(room, me),
    keys: [room.master],
  });
  return { id, by: 'master key', what, act, refusal: NO_KEY, ...more };
}

/** A call to the token's contract, signed with the old master key. */
function callByMaster(
  id: string,
  what: string,
  args: (room: Room, me: Party) => [string, ...xdr.ScVal[]],
  more: Partial<Attack> = {},
): Attack {
  const act: Attack['act'] = (net, room, me) => ({
    call: invoke(contractOf(net, room.token), ...args(room, me)),
    signers: [{ address: issuer(room), keys: [room.master] }],
  });
  return { id, by: 'master key', what, act, refusal: NO_KEY, ...more };
}

/** Each kind of claim takes a pot of its own, if there are enough. */
function claim(
  number: number,
  proof: (room: Room) => Proof,
  signer: (room: Room, me: Party) => Party | undefined,
): Attack['act'] {
  return (net, room, me, pots) => {
    const pot = Math.min(number, pots - 1);
    const party = signer(room, me);
    return {
      call: claimPot(net, room.token, pot, me.address, proof(room)),
      signers: party ? [party] : [],
    };
  };
}

export const ATTACKS: Attack[] = [
  byMaster('payment', 'pay new units', (room) => [
    Operation.payment({
      source: issuer(room),
      destination: holder(room),
      asset: room.token,
      amount: UNIT,
    }),
  ]),
  byMaster('path-send', 'pay new units along a path', (room) => [
    Operation.pathPaymentStrictSend({
      source: issuer(room),
      sendAsset: room.token,
      sendAmount: UNIT,
      destination: holder(room),
      destAsset: room.token,
      destMin: UNIT,
    }),
  ]),
  byMaster('path-receive', 'pay new units along a path, the other way round', (room) => [
    Operation.pathPaymentStrictReceive({
      source: issuer(room),
      sendAsset: room.token,
      sendMax: UNIT,
      destination: holder(room),
      destAsset: room.token,
      destAmount: UNIT,
    }),
  ]),
  byMaster('claimable', 'leave new units for somebody to pick up', (room) => [
    Operation.createClaimableBalance({
      source: issuer(room),
      asset: room.token,
      amount: UNIT,
      claimants: [new Claimant(holder(room))],
    }),
  ]),
  byMaster('sell-offer', 'open a new offer that sells units', (room) => [
    Operation.manageSellOffer({
      source: issuer(room),
      selling: room.token,
      buying: Asset.native(),
      amount: '1',
      price: '7',
    }),
  ]),
  byMaster('passive-offer', 'open a passive offer that sells units', (room) => [
    Operation.createPassiveSellOffer({
      source: issuer(room),
      selling: room.token,
      buying: Asset.native(),
      amount: '1',
      price: '8',
    }),
  ]),
  byMaster('buy-offer', 'buy XLM with new units', (room) => [
    Operation.manageBuyOffer({
      source: issuer(room),
      selling: room.token,
      buying: Asset.native(),
      buyAmount: '1',
      price: '0.1',
    }),
  ]),
  byMaster('pool', 'put new units into a trading pool', (room) => {
    const pool = new LiquidityPoolAsset(Asset.native(), room.token, 30);
    return [
      Operation.changeTrust({ source: issuer(room), asset: pool }),
      Operation.liquidityPoolDeposit({
        source: issuer(room),
        liquidityPoolId: toHex(
          getLiquidityPoolId('constant_product', pool.getLiquidityPoolParameters()),
        ),
        maxAmountA: '1',
        maxAmountB: '1',
        minPrice: '0.5',
        maxPrice: '2',
      }),
    ];
  }),
  byMaster('add-signer', 'give another key the same rights', (room) => [
    Operation.setOptions({
      source: issuer(room),
      // Nobody's key, or whoever has it would need no key of the issuer from here on.
      signer: { ed25519PublicKey: Keypair.random().publicKey(), weight: 1 },
    }),
  ]),
  byMaster('weight-back', 'turn the master key back on', (room) => [
    Operation.setOptions({ source: issuer(room), masterWeight: 1 }),
  ]),
  byMaster('home-domain', 'change the web address of the issuer', (room) => [
    Operation.setOptions({ source: issuer(room), homeDomain: 'example.com' }),
  ]),
  byMaster('data', 'write a note on the issuer', (room) => [
    Operation.manageData({ source: issuer(room), name: 'note', value: 'here' }),
  ]),
  byMaster('freeze', 'freeze a holder', (room) => [
    Operation.setTrustLineFlags({
      source: issuer(room),
      trustor: holder(room),
      asset: room.token,
      flags: { authorized: false },
    }),
    // Undone at once, or a token that is open would refuse the next attacks.
    Operation.setTrustLineFlags({
      source: issuer(room),
      trustor: holder(room),
      asset: room.token,
      flags: { authorized: true },
    }),
  ]),
  byMaster('clawback', 'take units back from a holder', (room) => [
    Operation.clawback({
      source: issuer(room),
      asset: room.token,
      from: holder(room),
      amount: UNIT,
    }),
  ]),
  byMaster(
    'merge',
    'delete the issuer, to open it again with its old key',
    (room, me) => [Operation.accountMerge({ source: issuer(room), destination: me.address })],
    { openSays: /has_sub_entries/ },
  ),
  {
    id: 'own-transaction',
    by: 'master key',
    what: 'send a transaction from the issuer itself',
    refusal: NO_KEY,
    act: (_, room) => ({
      from: { address: issuer(room), keys: [room.master] },
      operations: [
        Operation.payment({ destination: holder(room), asset: room.token, amount: UNIT }),
      ],
      keys: [],
    }),
  },
  {
    id: 'open-again',
    by: 'anybody',
    what: 'open the issuer account once more',
    refusal: /already_exist/,
    openSays: /already_exist/,
    act: (_, room) => ({
      operations: [Operation.createAccount({ destination: issuer(room), startingBalance: '2' })],
      keys: [],
    }),
  },
  callByMaster('contract-mint', 'mint through the token contract', (room) => [
    'mint',
    val.address(holder(room)),
    val.i128(1n),
  ]),
  callByMaster('contract-transfer', 'transfer new units through the token contract', (room) => [
    'transfer',
    val.address(issuer(room)),
    val.address(holder(room)),
    val.i128(1n),
  ]),
  callByMaster('contract-freeze', 'approve a holder through the token contract', (room) => [
    'set_authorized',
    val.address(holder(room)),
    xdr.ScVal.scvBool(true),
  ]),
  callByMaster('contract-clawback', 'take units back through the token contract', (room) => [
    'clawback',
    val.address(holder(room)),
    val.i128(1n),
  ]),
  {
    id: 'contract-approve',
    by: 'master key',
    what: 'hand out a new allowance',
    refusal: NO_KEY,
    act: (net, room, me) => ({
      call: approve(net, room.token, issuer(room), me.address, 0n, 0),
      signers: [{ address: issuer(room), keys: [room.master] }],
    }),
  },
  callByMaster(
    'contract-admin',
    'make somebody else the admin of the token contract',
    (_, me) => ['set_admin', val.address(me.address)],
    { last: true },
  ),
  {
    id: 'signed-before',
    by: 'master key',
    what: 'use a payment that was signed before the lock',
    refusal: NO_KEY,
    act: (_, room) => ({ signed: room.signedBefore }),
  },
  {
    id: 'claim-master',
    by: 'master key',
    what: 'claim the pot',
    refusal: NO_KEY,
    act: claim(
      2,
      (room) => ({ by: 'issuer', to: holder(room) }),
      (room) => ({ address: issuer(room), keys: [room.master] }),
    ),
  },
  {
    id: 'co-signer',
    by: 'co-signer',
    what: 'pay new units',
    refusal: NO_KEY,
    act: (_, room) => ({
      operations: [
        Operation.payment({
          source: issuer(room),
          destination: holder(room),
          asset: room.token,
          amount: UNIT,
        }),
      ],
      keys: [room.coSigner],
    }),
  },
  {
    id: 'claim-co-signer',
    by: 'co-signer',
    what: 'claim the pot',
    refusal: NO_KEY,
    act: claim(
      3,
      (room) => ({ by: 'issuer', to: holder(room) }),
      (room) => ({ address: issuer(room), keys: [room.coSigner] }),
    ),
  },
  {
    id: 'allowance',
    by: 'old partner',
    what: 'use the old allowance',
    leaks: true,
    refusal: NO_ALLOWANCE,
    act: (net, room) => {
      const partner = own(room.partner);
      return {
        call: transferFrom(net, room.token, partner.address, issuer(room), holder(room), 1n),
        signers: [partner],
      };
    },
  },
  {
    id: 'claim-allowance',
    by: 'old partner',
    what: 'claim the pot',
    leaks: true,
    refusal: NO_ALLOWANCE,
    act: claim(
      0,
      (room) => ({ by: 'allowance', spender: room.partner.publicKey(), to: holder(room) }),
      (room) => own(room.partner),
    ),
  },
  {
    id: 'old-offer',
    by: 'anybody',
    what: 'buy from the old offer of the issuer',
    leaks: true,
    refusal: /too_few_offers/,
    act: (_, room, me) => ({
      operations: [
        Operation.changeTrust({ asset: room.token }),
        Operation.pathPaymentStrictReceive({
          sendAsset: Asset.native(),
          sendMax: '60',
          destination: me.address,
          destAsset: room.token,
          destAmount: ON_SALE,
        }),
      ],
      keys: [],
    }),
  },
  {
    id: 'claim-delegate',
    by: 'anybody',
    what: 'claim the pot as a delegate of the issuer',
    refusal: NO_SIGNATURE,
    openSays: NO_SIGNATURE,
    act: claim(
      4,
      (room) => ({ by: 'issuer', to: holder(room) }),
      (room, me) => ({ address: issuer(room), keys: [], delegate: me }),
    ),
  },
  {
    id: 'claim-admin',
    by: 'anybody',
    what: 'claim the pot by showing another admin',
    last: true,
    refusal: NOTHING_PROVED,
    act: claim(
      4,
      () => ({ by: 'admin' }),
      () => undefined,
    ),
  },
  {
    id: 'claim-holders',
    by: 'anybody',
    what: 'claim the pot by counting the units of all holders',
    leaks: true,
    last: true,
    refusal: NOTHING_PROVED,
    act: claim(
      1,
      (room) => ({ by: 'holders', holders: [holder(room), ...(room.others ?? [])] }),
      () => undefined,
    ),
  },
];

/** What the new key of the seal can still do after the lock. */
export const byNewKey = (fresh: Keypair): Attack[] =>
  withKey(fresh, 'new key', 'new-key', ['payment', 'add-signer', 'contract-mint']);

/** What a key can still do that a thief has added with the master key, right before the swap. */
export const byThief = (added: Keypair): Attack[] =>
  withKey(added, 'slipped in', 'thief', ['payment', 'contract-mint', 'claim-master']);

/** Some of the attacks with the master key, tried with another one. */
function withKey(key: Keypair, by: Attack['by'], prefix: string, ids: string[]): Attack[] {
  return ids.map((id) => {
    const attack = ATTACKS.find((one) => one.id === id)!;
    const act: Attack['act'] = (net, room, me, pots) =>
      attack.act(net, { ...room, master: key }, me, pots);
    return { ...attack, id: `${prefix}-${id}`, by, act };
  });
}

/**
 * Sends one attack for real. A contract call goes on the ledger even if a trial
 * run says no, so that the refusal has a transaction. For that, `like` is the
 * same call where it worked, with the names of this room put in.
 */
export async function attempt(
  net: Net,
  me: Party,
  action: Action,
  like?: Prepared,
): Promise<Answer & { prepared?: Prepared }> {
  if ('signed' in action) return net.force(me, action.signed);
  if ('operations' in action) {
    return net.send(action.from ?? me, action.operations, action.keys);
  }
  let prepared: Prepared;
  try {
    prepared = await net.prepare(me.address, action.call);
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    if (!like) return { ok: false, said: error.message };
    prepared = like;
  }
  const answer = await net.force(me, await net.sign(prepared, action.signers));
  return { ...answer, prepared };
}

/** Turns a call for one room into the same call for another, by changing the names. */
export function sameFor(prepared: Prepared, names: [from: string, to: string][]): Prepared {
  const rename = <T>(value: T): T => {
    let text = JSON.stringify(value);
    for (const [from, to] of names) text = text.replaceAll(from, to);
    return JSON.parse(text);
  };
  const { operation, trial } = prepared;
  const auth = (trial.result?.auth ?? []).map((entry) =>
    xdr.SorobanAuthorizationEntry.fromJson(rename(entry.toJson())),
  );
  const data = xdr.SorobanTransactionData.fromJson(rename(trial.transactionData.build().toJson()));
  return {
    operation: xdr.Operation.fromJson(rename(operation.toJson())),
    trial: {
      ...trial,
      transactionData: new SorobanDataBuilder(data),
      result: trial.result && { ...trial.result, auth },
    },
  };
}
