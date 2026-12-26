import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Asset } from '@stellar/stellar-sdk';
import { issuerOf, parseAddress, parseToken } from '../src/token.ts';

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
    `USDC:${CIRCLE} and more`,
  ]) {
    assert.throws(() => parseToken(text), /CODE:ISSUER/, text);
  }
  assert.throws(
    () => parseToken(`USDC:${CIRCLE.slice(0, -1)}A`),
    /letters in this issuer is wrong/,
  );
});

test('whoever types something else hears what is missing', () => {
  assert.throws(() => parseToken('USDC'), /anybody can call a token USDC$/);
  assert.throws(() => parseToken('USDC:GAAAA'), /has 56 letters and digits, and this one has 5$/);
  assert.throws(() => parseToken(''), /for example USDC:GA5Z\.\.\.KZVN$/);
});

test('an address is an account or a contract', () => {
  const contract = Asset.native().contractId('some network');
  assert.equal(parseAddress(` ${CIRCLE}\n`), CIRCLE);
  assert.equal(parseAddress(contract), contract);
  for (const text of ['', 'nobody', CIRCLE.slice(1), `${CIRCLE}A`]) {
    assert.throws(() => parseAddress(text), /Not an address/, text);
  }
});

test('XLM has no issuer', () => {
  assert.throws(() => issuerOf(Asset.native()), /no issuer/);
});
