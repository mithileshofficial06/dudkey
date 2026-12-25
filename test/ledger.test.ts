/** The count reads raw bytes. The SDK writes them here, so both have to agree on the format. */

import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import { Address, Asset, Keypair, nativeToScVal, xdr } from '@stellar/stellar-sdk';
import { Ledger, nameOf } from '../scripts/ledger.ts';
import { val } from '../src/network.ts';

const [issuer, ann, bob] = Array.from({ length: 3 }, () => Keypair.random());
const XLM = Asset.native();
const ROOM = new Asset('ROOM', issuer!.publicKey());
const LONG = new Asset('LONGERNAME', issuer!.publicKey());
const nameIn = (token: Asset) => `${token.getCode()}:${token.getIssuer()}`;

/** What the XDR classes are made of. Only the bytes matter here. */
type Wire = any;
const wire = (asset: Asset): Wire => asset.toXDRObject().toXdrObject();
const account = (key: Keypair): Wire => key.xdrPublicKey().toXdrObject();
const bytes = (entry: Wire) => Buffer.from(xdr.BucketEntry.fromXdrObject(entry).toXdr());
const no = { v: 0 };

const alive = (data: Wire, type: 0 | 2 = 0) =>
  bytes({ type, liveEntry: { lastModifiedLedgerSeq: 7, data, ext: no } });
const deleted = (key: Wire) => bytes({ type: 1, deadEntry: key });

const line = (owner: Keypair, asset: Wire, balance: bigint): Wire => ({
  type: 1,
  trustLine: { accountId: account(owner), asset, balance, limit: 10n ** 18n, flags: 1, ext: no },
});
const offer = (seller: Keypair, offerId: bigint, from: Asset, to: Asset, amount: bigint): Wire => ({
  type: 2,
  offer: {
    sellerId: account(seller),
    offerId,
    selling: wire(from),
    buying: wire(to),
    amount,
    price: { n: 1, d: 2 },
    flags: 0,
    ext: no,
  },
});
const pool = (id: number, a: Asset, b: Asset, reserveA: bigint, reserveB: bigint): Wire => {
  const params = { assetA: wire(a), assetB: wire(b), fee: 30 };
  const shares = { totalPoolShares: 77n, poolSharesTrustLineCount: 3n };
  const constantProduct = { params, reserveA, reserveB, ...shares };
  const body = { type: 0, constantProduct };
  return { type: 5, liquidityPool: { liquidityPoolId: Buffer.alloc(32, id), body } };
};

const read = (...entries: Buffer[]) => {
  const ledger = new Ledger(8);
  for (const entry of entries) ledger.read(entry);
  return ledger;
};
const named = <T>(found: Map<string, T>) =>
  Object.fromEntries([...found].map(([token, value]) => [nameOf(token), value]));

suite('the reader of the ledger', () => {
  test('counts who holds some of a token', () => {
    const { tokens } = read(
      alive(line(ann!, wire(ROOM), 5n)),
      alive(line(bob!, wire(ROOM), 1n), 2),
      alive(line(ann!, wire(LONG), 1n)),
      alive(line(bob!, wire(LONG), 0n)),
      alive(line(bob!, { type: 3, liquidityPoolId: Buffer.alloc(32, 1) }, 9n)),
    );
    assert.deepEqual(named(tokens), { [nameIn(ROOM)]: 2, [nameIn(LONG)]: 1 });
  });

  test('believes the newest copy of an entry, which comes first', () => {
    const key = { type: 1, trustLine: { accountId: account(bob!), asset: wire(ROOM) } };
    const { tokens } = read(
      alive(line(ann!, wire(ROOM), 0n)),
      alive(line(ann!, wire(ROOM), 5n)),
      deleted(key),
      alive(line(bob!, wire(ROOM), 5n)),
    );
    assert.deepEqual(named(tokens), {});
  });

  test('adds up the XLM that others offer for a token', () => {
    const { loot, offers } = read(
      alive(offer(ann!, 1n, XLM, ROOM, 30n)),
      alive(offer(bob!, 2n, XLM, ROOM, 12n)),
      alive(offer(bob!, 3n, XLM, LONG, 5n)),
      alive(offer(bob!, 4n, LONG, ROOM, 1000n)),
    );
    assert.deepEqual(named(loot), { [nameIn(ROOM)]: 42n, [nameIn(LONG)]: 5n });
    assert.equal(offers.size, 0);
  });

  test('leaves out offers that were changed or taken back since', () => {
    const { loot } = read(
      alive(offer(ann!, 1n, XLM, ROOM, 30n)),
      alive(offer(ann!, 1n, XLM, ROOM, 90n)),
      deleted({ type: 2, offer: { sellerId: account(ann!), offerId: 2n } }),
      alive(offer(ann!, 2n, XLM, ROOM, 90n)),
      alive(offer(ann!, 3n, LONG, ROOM, 1n)),
      alive(offer(ann!, 3n, XLM, ROOM, 90n)),
    );
    assert.deepEqual(named(loot), { [nameIn(ROOM)]: 30n });
  });

  test('adds the XLM in a pool, and nothing else that lies there', () => {
    const { loot } = read(
      alive(pool(1, XLM, ROOM, 100n, 7n)),
      alive(pool(1, XLM, ROOM, 500n, 7n)),
      alive(pool(2, XLM, LONG, 10n, 7n)),
      alive(pool(3, ROOM, LONG, 1000n, 7n)),
      deleted({ type: 5, liquidityPool: { liquidityPoolId: Buffer.alloc(32, 4) } }),
      alive(pool(4, XLM, ROOM, 500n, 7n)),
      alive(offer(ann!, 1n, XLM, ROOM, 1n)),
    );
    assert.deepEqual(named(loot), { [nameIn(ROOM)]: 101n, [nameIn(LONG)]: 10n });
  });

  test('knows what an issuer sells itself, also from an older copy', () => {
    const { offers } = read(
      alive(offer(issuer!, 1n, ROOM, XLM, 9n)),
      alive(offer(ann!, 2n, LONG, XLM, 9n)),
      alive(offer(issuer!, 3n, XLM, LONG, 9n)),
      alive(offer(issuer!, 3n, LONG, XLM, 9n)),
    );
    assert.deepEqual([...offers].map(nameOf).sort(), [nameIn(LONG), nameIn(ROOM)]);
  });

  test('finds whom the contract of a token obeys, and who may spend from whom', () => {
    const contract = (token: Asset) => new Address(token.contractId('the network'));
    const stored = (token: Asset, key: xdr.ScVal, value: xdr.ScVal): Buffer => {
      const data = new xdr.ContractDataEntry({
        ext: xdr.ExtensionPoint.v0(),
        contract: contract(token).toScAddress(),
        key,
        durability: xdr.ContractDataDurability.persistent,
        val: value,
      });
      return alive({ type: 6, contractData: data.toXdrObject() });
    };
    const isObeying = (token: Asset, admin: string) => {
      const metadata = nativeToScVal({ name: nameIn(token) }, { type: { name: ['symbol'] } });
      const storage = [
        new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('METADATA'), val: metadata }),
        new xdr.ScMapEntry({ key: val.variant('Admin'), val: val.address(admin) }),
      ];
      const executable = xdr.ContractExecutable.contractExecutableStellarAsset();
      const instance = new xdr.ScContractInstance({ executable, storage });
      const here = xdr.ScVal.scvLedgerKeyContractInstance();
      return stored(token, here, xdr.ScVal.scvContractInstance(instance));
    };
    const allowance = val.variant(
      'Allowance',
      val.struct({
        from: val.address(issuer!.publicKey()),
        spender: val.address(ann!.publicKey()),
      }),
    );
    const { admins, contracts, allowances } = read(
      isObeying(ROOM, issuer!.publicKey()),
      isObeying(LONG, bob!.publicKey()),
      stored(ROOM, allowance, val.i128(5n)),
      stored(ROOM, val.variant('Balance', val.address(ann!.publicKey())), val.i128(5n)),
    );
    assert.deepEqual([...admins], [[nameIn(LONG), bob!.publicKey()]]);
    const [room, long] = [ROOM, LONG].map((token) => String(contract(token)));
    assert.deepEqual(Object.fromEntries(contracts), {
      [room!]: nameIn(ROOM),
      [long!]: nameIn(LONG),
    });
    assert.deepEqual([...allowances.values()], [[room, issuer!.publicKey(), ann!.publicKey()]]);
  });
});
