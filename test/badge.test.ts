import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import { Keypair } from '@stellar/stellar-sdk';
import { badge, badgeWords, noBadge } from '../src/badge.ts';
import letters from '../src/letters.json' with { type: 'json' };
import type { Pot, Proof } from '../src/pot.ts';
import type { Report, Verdict } from '../src/report.ts';

const ISSUER = Keypair.random().publicKey();
const NOON = Date.UTC(2026, 11, 25, 12) / 1000;
const XLM = 10_000_000n;

const pot = (xlm: bigint, funder = ISSUER): Pot => ({
  issuer: ISSUER,
  funder,
  refundTo: 'GHOME',
  most: 1000n,
  xlm,
  ends: NOON + 1,
  state: 'open',
});

const broken = (how: Proof['by'], xlm = 100n * XLM): Pot => ({
  ...pot(xlm),
  state: 'broken',
  broken: { finder: 'GFINDER', how, at: 1 },
});

const report = (verdict: Verdict, code = 'ROOM', change: Partial<Report> = {}): Report => ({
  version: 1,
  token: `${code}:${ISSUER}`,
  network: 'testnet',
  verdict,
  time: NOON,
  supply: 1000n,
  trustlines: 1,
  backing: { issuer: 0n, others: 0n },
  breaches: 0,
  pots: verdict === 'broken' ? [broken('allowance')] : [],
  potContract: 'here',
  ledger: 4242,
  ways: [],
  complete: true,
  allowancesSince: 1,
  hasContract: true,
  young: true,
  approves: false,
  ...change,
});

const VERDICTS: Verdict[] = ['sealed', 'backed', 'locked', 'unsure', 'leaking', 'open', 'broken'];

suite('the badge', () => {
  const says = (...of: Parameters<typeof report>) => badgeWords(report(...of)).join(' / ');
  const offer = { way: 'offer', id: '1', amount: 1n, wants: 'XLM', price: '1' } as const;

  test('says in two lines what we found', () => {
    const own = { pots: [pot(100n * XLM), pot(7n, 'GOTHER')] };
    assert.equal(
      says('sealed', 'ROOM', own),
      'No key to ROOM found / Its issuer pays 100 XLM to whoever has one',
    );
    const others = { pots: [pot(25n * XLM, 'GOTHER')] };
    assert.equal(
      says('backed', 'ROOM', others),
      'No key to ROOM found / Somebody pays 25 XLM to whoever has one',
    );
    assert.equal(says('locked'), 'No key to ROOM found / Nobody has put money on it');
    assert.equal(says('open'), 'More ROOM can be made / The issuer has a key');
    assert.equal(
      says('leaking', 'ROOM', { ways: [offer] }),
      'More ROOM can be made / Locked, with one way left open',
    );
  });

  test('never says that no more can be made, because nobody can know that', () => {
    for (const verdict of VERDICTS) {
      const words = badge(report(verdict));
      assert.doesNotMatch(words, /no more/i, verdict);
    }
  });

  test('says so if we could not look everywhere, also if there is money', () => {
    assert.equal(says('unsure'), 'No key to ROOM found so far / An old allowance may be missing');
    assert.equal(
      says('unsure', 'ROOM', { pots: [pot(100n * XLM)] }),
      'No key to ROOM found so far / An old allowance may be missing. 100 XLM for whoever has it',
    );
  });

  test('tells a token that a contract makes from one with a hole', () => {
    const [account, contract] = [ISSUER, 'CAAA'].map((who) => ({ way: 'admin', who }) as const);
    assert.equal(
      says('leaking', 'ROOM', { ways: [contract!] }),
      'More ROOM can be made / Only by the rules of a contract',
    );
    assert.match(says('leaking', 'ROOM', { ways: [account!] }), /one way left open$/);
    assert.match(says('leaking', 'ROOM', { ways: [contract!, offer] }), /2 ways left open$/);
  });

  test('says what was shown when a promise broke, and not more than that', () => {
    const shown: Record<Proof['by'], string> = {
      issuer: 'An old key still worked',
      allowance: 'An old allowance still worked',
      admin: 'Its contract obeyed somebody else',
      holders: 'There were more than it said',
    };
    for (const [how, words] of Object.entries(shown) as [Proof['by'], string][]) {
      const stranger = { ...broken('issuer', 5n), funder: 'GOTHER' };
      const pots = [broken('admin', 1n), broken(how), stranger];
      assert.equal(
        says('broken', 'ROOM', { pots }),
        `ROOM broke its promise / ${words}. The finder got 100 XLM`,
      );
    }
  });

  test('does not forget a broken promise when there is a new one', () => {
    const pots = [broken('issuer'), broken('issuer'), pot(100n * XLM)];
    assert.match(says('sealed', 'ROOM', { pots, breaches: 1 }), /one, after one broken promise$/);
    assert.match(says('sealed', 'ROOM', { pots, breaches: 2 }), /one, after 2 broken promises$/);
  });

  test('says who made the token, on which network, and when we looked', () => {
    const maker = `${ISSUER.slice(0, 4)}...${ISSUER.slice(-4)}`;
    for (const network of ['testnet', 'mainnet'] as const) {
      const svg = badge(report('locked', 'USDC', { network }));
      assert.ok(svg.includes(`. Made by ${maker} on ${network}. Seen on 25 Dec 2026. `), svg);
      assert.match(svg, /At ledger 4242, by Dudkey<\/title>/);
    }
  });

  test('warns of a token that borrows the name of a larger one', () => {
    const namesake = { token: 'USDC:GOTHER', holders: 1_021_333 };
    const pots = [pot(100n * XLM)];
    const [real, fake] = [{}, { namesake }].map((change) =>
      badge(report('sealed', 'USDC', { network: 'mainnet', pots, ...change })),
    ) as [string, string];
    assert.match(real, /<title>No key to USDC found\. Its issuer pays 100 XLM/);
    assert.match(
      fake,
      /<title>No key to USDC found\. Not the USDC with 1,021,333 holders\. Its issuer pays 100 XLM/,
    );
    assert.doesNotMatch(fake, /GOTHER/);
    const borrowed = badge(report('sealed', 'XLM', { pots }));
    assert.match(
      borrowed,
      /<title>No key to fake XLM found\. Not the XLM of the network itself\. /,
    );
    assert.match(badge(report('open', 'XLM')), /<title>More fake XLM can be made\. /);
    // The green one is for the others.
    const colour = (svg: string) => /<path fill="(#\w+)"/.exec(svg)![1];
    assert.equal(colour(fake), colour(badge(report('locked'))));
    assert.notEqual(colour(fake), colour(real));
  });

  test('is one picture that loads nothing and needs no font', () => {
    const svg = badge(report('open'));
    assert.match(svg, /^<svg [^>]*viewBox="0 0 \d+ 72"/);
    assert.match(svg, /<title>More ROOM can be made\. The issuer has a key\. Made by G/);
    assert.doesNotMatch(svg, /<text|<image|href|url\(|NaN|undefined/);
  });

  test('grows with the name of the token, and keeps its small letters', () => {
    const wide = (svg: string) => Number(/width="(\d+)"/.exec(svg)![1]);
    const [short, long] = ['Y', 'TWELVELETTER'].map((code) => wide(badge(report('open', code))));
    assert.ok(long! > short! + 50);
    assert.notEqual(badge(report('open', 'yXLM')), badge(report('open', 'YXLM')));
  });

  test('has a letter for everything it may have to write', () => {
    const namesake = { token: 'ROOM:GOTHER', holders: 1_234_567_890 };
    const texts = VERDICTS.map((verdict) => badge(report(verdict, 'ROOM', { namesake })));
    const code = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const words = texts.map((svg) => /<title>(.*)<\/title>/.exec(svg)![1]).join('');
    const missing = [...`${words.toUpperCase()}${code}.,`].filter(
      (sign) => sign !== ' ' && !(sign in letters),
    );
    assert.deepEqual(missing, []);
  });

  test('is not empty when nobody could look', () => {
    const svg = noBadge('The network gave no answer');
    assert.match(svg, /<title>Nobody could look\. The network gave no answer\. Try again in a/);
    assert.doesNotMatch(svg, /NaN|undefined/);
  });

  test('shows the text of a stranger as text, and never as a part of the picture', () => {
    const svg = noBadge('Not an address: </title><a href="https://evil.example">&</a>');
    assert.doesNotMatch(svg, /<a |evil\.example"/);
    assert.match(svg, /Not an address: &#60;\/title&#62;&#60;a href=/);
  });
});
