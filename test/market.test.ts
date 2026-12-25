import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import { lootOf } from '../src/market.ts';
import { Pretend } from './pretend.ts';

suite('what a thief could get', () => {
  const loot = (world: Pretend) => world.run(() => lootOf(world.net, world.token));

  test('is nothing where nobody wants the token', async () => {
    assert.equal(await loot(new Pretend()), 0n);
  });

  test('is all XLM on offer, however many pages of it there are', async () => {
    const world = new Pretend();
    world.bids = Array(450).fill('2.5000000');
    assert.equal(await loot(world), 1125_0000000n);
    assert.equal(world.urls.filter((url) => url.includes('/offers')).length, 3);
  });

  test('is the XLM of the pool too, and not what lies there of the token', async () => {
    const world = new Pretend();
    world.pool = '30.0000001';
    assert.equal(await loot(world), 30_0000001n);
    world.bids = ['1.0000000'];
    assert.equal(await loot(world), 31_0000001n);
  });

  test('is not nothing just because nobody answers', async () => {
    const world = new Pretend();
    world.silent = /liquidity_pools/;
    await assert.rejects(loot(world), /Horizon said 400/);
  });
});
