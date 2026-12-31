/** What we say in public has to match what is in the files. */

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { suite, test } from 'node:test';
import census from '../data/mainnet-census.json' with { type: 'json' };
import final from '../data/final-list.json' with { type: 'json' };
import lists from '../data/lists.json' with { type: 'json' };
import testnet from '../deployments/testnet.json' with { type: 'json' };
import crowd from '../evidence/holders.json' with { type: 'json' };
import race from '../evidence/deadlines.json' with { type: 'json' };
import rounds from '../evidence/size-rule.json' with { type: 'json' };
import recorded from '../evidence/receipts.json' with { type: 'json' };
import run from '../evidence/testnet-run.json' with { type: 'json' };
import wallets from '../evidence/wallets.json' with { type: 'json' };
import { pretty, toUnits } from '../src/amount.ts';
import { ATTACKS } from '../src/attacks.ts';
import { isPassed, summary, thousands as count } from '../src/census.ts';
import { payoutOf } from '../src/payout.ts';
import type { Receipt } from '../src/receipt.ts';
import type { Verdict } from '../src/report.ts';
import { dayAt, dayOf } from '../src/time.ts';
import { faultsOf } from './schema.ts';

const PAGE = 'https://mithileshofficial06.github.io/dudkey/';
const file = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const text = (path: string) =>
  file(path)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
const page = text('../web/index.html');
const short = text('../README.md');
const details = text('../docs/details.md');
/** The README is the short version. What one of the two says is in here. */
const readme = `${short} ${details}`;
const security = text('../SECURITY.md');
const comparison = text('../docs/comparison.md');
const guide = text('../docs/check-it-yourself.md');

suite('the census', () => {
  const { leaking, promised, largest, websites, bytesRead } = census;
  const { locked, leaking: open, selling, contracts, holders } = summary(census);
  const { entries, day, closed, covered, promising, broken } = summary(census);
  const at = (atLeast: number) =>
    census.tokens.find(({ holdersAtLeast }) => holdersAtLeast === atLeast)!;
  const says = (where: string, ...claims: string[]) =>
    claims.forEach((claim) => assert.ok(where.includes(claim), claim));
  /** Some issuers have made dozens of tokens. */
  const issuers = (tokens: { token: string }[]) =>
    new Set(tokens.map(({ token }) => token.split(':')[1])).size;

  test('is told right on the page', () => {
    says(
      page,
      `${promising} issuers on Stellar name a limit on their website. ${broken} have gone past it already`,
      `${locked} tokens on the real network have a locked issuer`,
      `${open} of them can still grow: ${selling} through an offer that stayed open, ` +
        `${contracts} through another contract`,
      `${covered} % of the ${closed} larger ones whose lock holds need no more than 1,000 XLM in a pot`,
      `${entries} million records, read on ${day} .`,
    );
  });

  test('is told right in the README', () => {
    const others = leaking.filter(({ ways }) => ways.every(({ way }) => way === 'admin'));
    const large = leaking.filter((one) => one.holders >= 100);
    const offer = leaking.flatMap(({ ways }) =>
      ways.flatMap((way) => ('amount' in way ? [way] : [])),
    )[0]!;
    const billions = (Number(offer.amount) / 1e9).toFixed(1);
    const together = leaking.reduce((sum, one) => sum + one.holders, 0);
    const aqua = largest.find(({ token }) => token.startsWith('AQUA:GBNZILST'))!;
    says(
      readme,
      `${count(aqua.holders)} accounts hold a token called AQUA`,
      `${entries} million records, on ${day} (`,
      `${Math.round(bytesRead / 1e9)} GB unpacked`,
      `Their issuer is locked | ${locked} | ${count(at(100).locked)} |`,
      `**${leaking.length}**: ${selling} through an offer, ` +
        `${others.length} because their contract obeys another one, ` +
        `0 through an allowance | ${large.length} |`,
      `Their issuer was deleted | ${count(at(1).gone)} | ${count(at(100).gone)} |`,
      `The ${leaking.length} tokens have ${count(together)} of them`,
      `offer has ${holders} of them, and ${billions} billion more of it are for sale`,
      `${count(at(100).locked)} tokens with a hundred holders or more have a locked issuer`,
      `All ${count(at(1).tokens)} that somebody holds`,
    );
    assert.equal(leaking.length, Number(selling) + others.length);
  });

  test('is small, and we say how small', () => {
    const large = leaking.filter(({ holders }) => holders >= 100).length;
    const [all, many] = [at(1).locked, at(100).locked];
    // One digit that is not zero. More would sound as if we knew better.
    const part = (some: number, of: number) => `${Number(((some / of) * 100).toPrecision(1))} %`;
    says(
      readme,
      `${part(leaking.length, all)} of all locked tokens have one, and ${part(large, many)} of those`,
    );
    says(
      comparison,
      `found ${count(all)} locked tokens that somebody holds`,
      `call all ${leaking.length} locked`,
      `would find ${contracts} of them, and miss the ${selling} with an open offer`,
      `That is ${part(leaking.length, all)} of the locked tokens, and ${large} of the ${count(many)}`,
      `which is ${part(large, many)}`,
    );
    says(guide, `Of ${count(all)} locked tokens more can still be made of ${leaking.length}`);
    assert.ok(leaking.every(({ ways }) => ways.every(({ way }) => way !== 'allowance')));
  });

  test('says how large a pot has to be', () => {
    const { tokens, enough } = census.pots;
    const table = enough.slice(0, -1).map(({ xlm, tokens: good }, at) => {
      const part = at < 3 ? `${Math.round((good / tokens) * 100)} %` : `all but ${tokens - good}`;
      return `| ${count(xlm)} XLM | ${count(good)} of them, ${part} |`;
    });
    const aqua = largest.find(({ token }) => token.startsWith('AQUA:GBNZILST'))!;
    says(
      readme,
      `for the ${count(tokens)} tokens with a hundred holders or more that are locked`,
      ...table,
      `It took ${count(Math.ceil(Number(aqua.loot)))} XLM when we counted`,
      `Of ${count(tokens)} nobody can make more`,
      `one of the ${Object.keys(census.names).length} tokens that most accounts know`,
    );
    assert.equal(table.length, 4);
  });

  test('says how long the size of a pot is right', () => {
    const { readAt, tokens } = rounds;
    const all = tokens.map(({ token, seen }) => {
      const sums = seen.map(({ xlm }) => xlm);
      const before = Number(largest.find((one) => one.token === token)!.loot);
      const single = Math.max(...seen.map((one) => one.largest / Math.max(1, one.xlm)));
      return { token, sums, before, single };
    });
    const moved = (sums: number[], by: number) =>
      Math.max(...sums) > Math.max(1, Math.min(...sums)) * by;
    const since = (by: number) =>
      all.filter(({ sums, before }) => moved([before, sums.at(-1)!], by));
    const hours = (Date.parse(readAt.at(-1)!) - Date.parse(readAt[0]!)) / 3_600_000;
    const often = all.filter(({ sums }) => moved(sums, 1.1)).length;
    says(
      readme,
      `On ${dayOf(readAt[0]!)} we added it up twelve times within three hours`,
      `For ${all.filter(({ sums }) => !moved(sums, 1)).length} of them it never moved, ` +
        `and for ${often || 'none'} by more than a tenth`,
      `count of the day before it had for ${since(1.1).length}, and for AQUA by more than half`,
      `for ${all.filter(({ single }) => single > 0.5).length} of them a single order`,
    );
    assert.deepEqual([readAt.length, all.length, Math.ceil(hours)], [12, 100, 3]);
    assert.deepEqual(
      since(1.5).map(({ token }) => token.split(':')[0]),
      ['AQUA'],
    );
    // "A pot of any size in the table would have got the same answer each time."
    for (const { xlm } of census.pots.enough.slice(0, -1)) {
      for (const { token, sums, before } of all) {
        const answers = new Set([before, ...sums].map((sum) => sum < Number(xlm)));
        assert.equal(answers.size, 1, `${xlm} XLM for ${token}`);
      }
    }
  });

  test('compares what teams promise with what there is', () => {
    const open = promised.filter((one) => !one.locked);
    const passes = ({ most, supply }: { most: string; supply: string }) =>
      isPassed({ most: toUnits(most), supply: toUnits(supply) });
    const [broken, kept] = [true, false].map((is) => open.filter((one) => passes(one) === is));
    const passed = promised.filter(passes);
    says(
      readme,
      `They name ${count(websites.websites)} websites, and ${websites.answered} of these answered`,
      `${promised.length} tokens of ${issuers(promised)} issuers have such a promise`,
      `of **${passed.length}** there are more already. Only ${issuers(passed)} issuers`,
      `${open.length} tokens with a hundred holders or more promise an end while their issuer can go on`,
      `more already of ${broken!.length} of them, which ${issuers(broken!)} issuers have made`,
      `The other ${kept!.length}, of ${issuers(kept!)} issuers, have kept their word so far`,
    );
    // A few people have made most of them. We say what is left without these.
    const mass = ({ site }: { site: string }) => /odin|airdrop/i.test(site);
    const [many, others] = [passed.filter(mass), promised.filter((one) => !mass(one))];
    says(
      details,
      `${many.length} of the ${passed.length} have their page at one of ` +
        `${new Set(many.map(({ site }) => site)).size} addresses with`,
      `${issuers(others.filter(passes))} of ${issuers(others)} issuers have still made more`,
    );
    says(
      short,
      `**${issuers(promised)} issuers name a limit on their website, and ${issuers(passed)} have gone past it ` +
        `already.** They made ${passed.length} such tokens, and ${broken!.length} of these are not even locked`,
    );
  });

  test('is told the same way in the short README and in the details', () => {
    const { length: growing } = lists.tokens.filter(({ verdict }) =>
      ['open', 'leaking'].includes(verdict),
    );
    says(
      short,
      `on ${day}`,
      `${locked} tokens have a locked issuer, and more can still be made of **${open}**`,
      `${lists.tokens.length} tokens that wallets call verified, looked at on mainnet. More can be made of ${growing}`,
      `our ${recorded.receipts.length} recorded receipts`,
    );
  });
});

suite('the lists of wallets', () => {
  const { tokens } = lists;
  const of = (...verdicts: Verdict[]) =>
    tokens.filter(({ verdict }) => verdicts.includes(verdict as Verdict));
  const growing = of('open', 'leaking').length;
  const sum = (key: 'entries' | 'notes') => lists.lists.reduce((all, one) => all + one[key], 0);

  test('are told right in the README and in the guide', () => {
    const names = lists.lists.map(({ by }) => by).join(', ');
    for (const claim of [
      `${tokens.length} tokens that wallets call verified, looked at on mainnet. More can be made of ${growing}`,
      `On ${dayOf(lists.readAt)} we looked at`,
      `all ${tokens.length} classic tokens`,
      `Their issuer has a key | ${of('open').length} |`,
      `Their issuer is locked, and a contract can make more all the same | ${of('leaking').length} |`,
      `We found no way to make more | ${of('locked', 'sealed', 'backed').length} |`,
      `Most of the ${growing} are no fault`,
      `The four lists have ${sum('entries')} entries, and one of them has a note`,
      `those of ${names.replace(/, (\w+)$/, ' and $1')}`,
    ]) {
      assert.ok(readme.includes(claim), claim);
    }
    assert.ok(guide.includes(`where more can be made: ${growing} of ${tokens.length}`));
    // Every token is in the table of the README, and only contracts can make more of the six.
    assert.equal(growing + of('locked', 'sealed', 'backed').length, tokens.length);
    assert.ok(of('leaking').every(({ note }) => note.includes('but a contract can make more')));
    assert.equal(sum('notes'), 1);
  });

  test('can be other ones on the page, and we say so', () => {
    assert.ok(file('../.github/workflows/pages.yml').includes('run: node scripts/lists.ts'));
    for (const text of [readme, guide]) {
      assert.ok(text.includes('reads the lists again whenever we publish it'));
    }
  });

  test('give a list of the final ones, from the same day', () => {
    assert.deepEqual(faultsOf(final), []);
    assert.deepEqual(
      final.assets.map(({ code, issuer }) => `${code}:${issuer}`).sort(),
      of('locked', 'sealed', 'backed')
        .map(({ token }) => token)
        .sort(),
    );
    assert.ok(final.description.includes(lists.readAt.slice(0, 10)));
  });
});

suite('the contracts', () => {
  test('are as small as the README says', () => {
    const [pot, warranty] = ['pot', 'warranty'].map(
      (name) => file(`../contracts/${name}/src/lib.rs`).trimEnd().split('\n').length,
    );
    assert.ok(readme.includes(`${pot} and ${warranty} lines without their tests`));
  });
});

test('an open way does not have to break the promise of a website', () => {
  const both = census.leaking.flatMap(({ token, ways }) => {
    const told = census.promised.find((one) => one.token === token);
    return told ? [{ ways, most: toUnits(told.most), supply: toUnits(told.supply) }] : [];
  });
  assert.equal(both.length, 1, 'the README tells of one token with an open way and a promise');
  const [{ ways, most, supply }] = both as [(typeof both)[number]];
  assert.ok(ways.every(({ way }) => way === 'offer'));
  const all = ways.reduce((sum, way) => sum + toUnits('amount' in way ? way.amount : '0'), supply);
  assert.ok(all <= most && supply < all);
  for (const claim of [
    `One of the ${census.leaking.length} tokens has one, of ${pretty(most)} at most`,
    `with every offer used up there would be ${pretty(all)}`,
  ]) {
    assert.ok(readme.includes(claim), claim);
  }
});

test('tools that lock tokens have customers who could show that it holds', () => {
  const theirs = census.promised.filter(({ site }) => site.endsWith('.stellarmint.io'));
  const leaks = new Set(census.leaking.map(({ token }) => token));
  assert.ok(theirs.every(({ locked, token }) => locked && !leaks.has(token)));
  const { length } = theirs;
  const names: Record<string, { token: string }> = census.names;
  const shared = theirs.filter(({ token }) => {
    const known = names[token.split(':')[0]!.toUpperCase()];
    return known !== undefined && known.token !== token;
  });
  for (const claim of [
    `${length} tokens with a hundred holders or more have their page at StellarMint. All ${length} are locked`,
    `for the ${length} tokens of StellarMint. Nobody can make more of any of them. ${['No one has', 'One has', 'Two have', 'Three have'][shared.length]} the name of a token with more holders`,
  ]) {
    assert.ok(readme.includes(claim), claim);
  }
});

suite('the run on testnet', () => {
  const answers = run.attacks.map(({ id, answers }) => ({ id, ...answers }));

  test('gave the numbers of the README', () => {
    const score = (name: 'OPENED' | 'BYBOOK' | 'SEALED') => {
      const tried = answers.flatMap((answer) => (name in answer ? [answer[name]!] : []));
      return `${tried.filter(({ ok }) => ok).length} of ${tried.length}`;
    };
    const row = `| ${score('OPENED')} | **${score('BYBOOK')}** | **${score('SEALED')}** |`;
    for (const text of [short, details]) assert.ok(text.includes(row));
  });

  test('is on the page with the payouts before its receipts are', () => {
    const { sales } = payoutOf(recorded.receipts as Receipt[], 'BYBOOK');
    const sum = (key: 'price' | 'kept') => pretty(sales.reduce((all, one) => all + one[key], 0n));
    assert.equal(sales.length, 3);
    const back = `<!-- room: Three buyers got ${sum('kept')} XLM back. -->`;
    assert.ok(file('../web/payout/index.html').includes(back), back);
    const words = `Three people had bought BYBOOK with a warranty. They paid ${sum('price')} XLM, and ${sum('kept')} came back`;
    assert.ok(text('../web/payout/index.html').includes(words), words);
  });

  test('says for which sales one proof counted', () => {
    for (const { pot, minutes, got, settled } of race.sales) {
      const came = pot > 0 ? 'to the other pot' : got === 'seller' ? 'too late' : 'in time';
      const went = got === 'seller' ? 'to the seller' : 'back to the buyer';
      const row = `| ${minutes} minutes | ${came} | [${went}](${PAGE}receipt/?${settled}) |`;
      assert.ok(readme.includes(row), row);
    }
  });

  test('used the contracts that we name', () => {
    assert.equal(run.pot, testnet.pot);
    assert.equal(run.warranty.contract, testnet.warranty.contract);
    assert.ok(file('../web/index.html').includes(run.pot));
    // What testnet ran on that day is what CI builds from the source.
    assert.deepEqual(run.code, { pot: testnet.wasmHash, warranty: testnet.warranty.wasmHash });
    const day = dayAt(Date.parse(run.ranAt) / 1000);
    assert.ok(guide.includes(`On ${day} its sha256 was`));
    for (const code of Object.values(run.code)) assert.ok(guide.includes(`\`${code}\``));
    for (const contract of [run.pot, run.warranty.contract]) {
      for (const text of [short, details]) {
        assert.ok(text.includes(`explorer/testnet/contract/${contract}`));
        assert.ok(text.includes(`\`${contract}\``));
      }
    }
  });

  test('has every transaction that the README points at', () => {
    const kept = new Map([
      ...run.warranty.trades.map(({ what, hash }): [string, string] => [hash, what]),
      ...run.attacks.flatMap(({ id, answers }) =>
        Object.values(answers).flatMap(({ ok, hash }): [string, string][] =>
          hash ? [[hash, ok ? id : `${id}, refused`]] : [],
        ),
      ),
      [crowd.claim, `claim with ${crowd.holders} holders`],
      [race.proof, 'the proof for four sales'],
      ...race.sales.map(({ minutes, settled }): [string, string] => [
        settled,
        `the sale with ${minutes} minutes`,
      ]),
      ...wallets.signed.map(({ transaction, what }): [string, string] => [
        transaction,
        `${what}, by hand`,
      ]),
    ]);
    const links = readme.matchAll(/(?:testnet\/tx\/|receipt\/\?)([0-9a-f]{64})/g);
    const shown = [...links].map(([, hash]) => kept.get(hash!));
    assert.deepEqual(shown, [
      'BYBOOK: the promise was broken, so the buyer gets 40 XLM back',
      'claim-allowance, refused',
      'claim-master',
      'claim-allowance',
      'claim-admin',
      'claim-holders',
      'claim with 199 holders',
      ...Array(3).fill('BYBOOK: the promise was broken, so the buyer gets 40 XLM back'),
      'SEALED: the promise held, so the seller gets the other 40 XLM',
      'the proof for four sales',
      ...[2, 9, 12, 6].map((minutes) => `the sale with ${minutes} minutes`),
      ...['lock', 'lock', 'open', 'open', 'open', 'buy', 'buy', 'offer', 'withdraw', 'claim'].map(
        (what) => `${what}, by hand`,
      ),
    ]);
    assert.equal(crowd.pot, testnet.pot);
  });

  test('leaves out nothing that our two wallets have signed by hand', () => {
    const { signed } = wallets;
    assert.ok(signed.every(({ transaction }) => readme.includes(`testnet/tx/${transaction}`)));
    assert.ok(signed.every(({ ok }) => ok) && signed.length === 10);
    for (const claim of ['wallets of our own', 'All ten transactions went through'])
      assert.ok(readme.includes(claim));
  });

  test('tried every attack, and none worked on the sealed token', () => {
    assert.equal(run.asExpected, true);
    for (const { id } of ATTACKS)
      assert.ok(
        answers.some((answer) => answer.id === id),
        id,
      );
    assert.ok(answers.every(({ SEALED }) => SEALED.ok === false));
    assert.ok(security.includes(`${answers.length} on a sealed token, and none works`));
  });

  test('shows what the usual lock leaves open', () => {
    const leaks = ATTACKS.filter(({ leaks }) => leaks).map(({ id }) => id);
    const worked = answers.filter((answer) => 'BYBOOK' in answer && answer.BYBOOK?.ok);
    assert.deepEqual(worked.map(({ id }) => id).sort(), leaks.sort());
  });
});

suite('what was tried on the contracts', () => {
  const lines = (path: string, start: RegExp) =>
    file(path)
      .split('\n')
      .filter((line) => start.test(line)).length;

  test('is counted right on the page about security', () => {
    const tests = (name: string) => lines(`../contracts/${name}/src/test.rs`, /^\s*#\[test\]/);
    assert.ok(security.includes(`${tests('pot')} for [the pot]`));
    assert.ok(security.includes(`${tests('warranty')} for [the warranty]`));
    assert.ok(readme.includes(`${tests('pot') + tests('warranty')} for the contracts`));
    for (const name of ['pot', 'warranty']) {
      assert.match(
        readme,
        new RegExp(`contracts/${name}\\]\\([^)]+\\) \\|[^|]*with ${tests(name)} tests`),
      );
    }
    assert.ok(security.includes(`points at ${lines('../.github/scanner.txt', /^[a-z]/)} places`));
  });
});

suite('the links to our own site', () => {
  const here = (path: string) => existsSync(new URL(`../${path}`, import.meta.url));
  /** The build makes these under that name, from files that are somewhere else. */
  const made = file('../web/vite.config.ts');
  const isThere = (path: string) => {
    if (path === '' || path.endsWith('/'))
      return (
        here(`web/${path}index.html`) || (path === 'example/' && here('examples/listing-desk'))
      );
    return here(`web/public/${path}`) || made.includes(`'${path}'`);
  };

  test('lead to something', () => {
    for (const where of ['README.md', 'docs/check-it-yourself.md', 'docs/comparison.md']) {
      const links = file(`../${where}`).split(PAGE).slice(1);
      const paths = links.map((rest) => rest.match(/^[\w./-]*/)![0].replace(/\.$/, ''));
      assert.ok(paths.length > 0, `${where} has no link to our site`);
      for (const path of paths) assert.ok(isThere(path), `${where} leads to ${PAGE}${path}`);
    }
  });
});
