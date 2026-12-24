import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Asset } from '@stellar/stellar-sdk';
import { issuerOf, parseToken } from '../src/token.ts';

const CIRCLE = 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN';

test('a token is read the way people and explorers write it', () => {
  for (const text of [
    `USDC:${CIRCLE}`,
    `USDC-${CIRCLE}`,
    `USDC-${CIRCLE}-1`,
    ` USDC:${CIRCLE}\n`,
  ]) {
    const token = parseToken(text);
    assert.equal(token.getCode(), 'USDC');
    assert.equal(issuerOf(token), CIRCLE);
  }
});

test('anything else is refused', () => {
  for (const text of [
    '',
    'USDC',
    CIRCLE,
    `:${CIRCLE}`,
    `THIRTEENCHARS:${CIRCLE}`,
    `USDC:${CIRCLE.slice(0, -1)}A`, // One letter is wrong.
    `USDC:${CIRCLE} and more`,
  ]) {
    assert.throws(() => parseToken(text), /CODE:ISSUER/, text);
  }
});

test('XLM has no issuer', () => {
  assert.throws(() => issuerOf(Asset.native()), /no issuer/);
});
