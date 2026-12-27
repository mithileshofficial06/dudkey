import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import { Keypair } from '@stellar/stellar-sdk';
import { toUnits } from '../src/amount.ts';
import { decide } from '../src/decide.ts';
import { MAINNET } from '../src/network.ts';
import {
  type Looked,
  type Note,
  byRank,
  compare,
  inShort,
  listToJson,
  lookAtAll,
  reasonOf,
  tokensIn,
} from '../src/watch.ts';
import { COUNT, SOMEBODY, about } from './pretend.ts';

const [ONE, TWO] = [Keypair.random().publicKey(), Keypair.random().publicKey()];
const SHORT = `${SOMEBODY.slice(0, 4)}...${SOMEBODY.slice(-4)}`;

/** The answer about a token of which only the named things are special. */
const look = (...ledger: Parameters<typeof about>) => ask(0, ...ledger);

/** The same for somebody who wants so many XLM behind the promise, for 30 days. */
async function ask(xlm: number, ...ledger: Parameters<typeof about>): Promise<Looked> {
  const report = await about(...ledger);
  return { ...decide(report, { days: 30, xlm: toUnits(String(xlm)) }), report };
}

suite('a list that somebody has pasted', () => {
  test('is read however it is written, and each token once', () => {
    const text = `
      # from our spreadsheet
      ROOM:${ONE}
      ROOM-${ONE}
      BED\t${TWO}
      "DESK","${TWO}",listed
      https://stellar.expert/explorer/public/asset/LAMP-${ONE}?order=desc
      KEY ${ONE}, DOOR ${TWO}
    `;
    assert.deepEqual(tokensIn(text), {
      tokens: [
        `ROOM:${ONE}`,
        `BED:${TWO}`,
        `DESK:${TWO}`,
        `LAMP:${ONE}`,
        `KEY:${ONE}`,
        `DOOR:${TWO}`,
      ],
      unread: [],
    });
  });

  test('names each line without a token, so that none is left out silently', () => {
    const typo = `BED:${ONE.slice(0, -1)}${ONE.endsWith('A') ? 'B' : 'A'}`;
    const short = `ROOM:${ONE.slice(0, -1)}`;
    const { tokens, unread } = tokensIn(`${typo}\n${short}\n${ONE}\nAQUA\nDOOR:${TWO}`);
    assert.deepEqual(tokens, [`DOOR:${TWO}`]);
    assert.deepEqual(unread, [typo, short, ONE, 'AQUA']);
  });

  test('may start with the names of its columns', () => {
    const list = tokensIn(`Asset code;Issuer\nROOM;${ONE}\nIssuer unknown`);
    assert.deepEqual(list, { tokens: [`ROOM:${ONE}`], unread: ['Issuer unknown'] });
    // A token with that name is a token, and one with a typo has to be named.
    assert.deepEqual(tokensIn(`TOKEN:${ONE}`).tokens, [`TOKEN:${ONE}`]);
    assert.equal(tokensIn(`TOKEN:${ONE.slice(1)}`).unread.length, 1);
  });
});

suite('the answer about a list', () => {
  const FAILED = new Error('The network gave no answer');
  const fine = () => look([]);
  const offered = (amount: string) => look([], (room) => room.offers.set('7', amount));
  const doubtful = () => look([], (room) => (room.young = false));

  test('has a headline that says nothing good while something is missing', async () => {
    const short = (...answers: (Looked | Error)[]) =>
      inShort(new Map(answers.map((answer, number) => [String(number), answer])));
    assert.equal(short(await fine(), await fine()), 'We found no key to any of them');
    assert.equal(short(await fine()), 'We found no key');
    assert.equal(short(await fine(), FAILED), 'We could not look at 1 of 2');
    assert.equal(short(await fine(), FAILED, await doubtful()), 'Look twice at 1 of 3');
    assert.equal(short(FAILED, await offered('5'), await doubtful()), '1 of 3 can still grow');
  });

  test('starts with what needs a look', async () => {
    const answers = new Map<string, Looked | Error>([
      ['a', await fine()],
      ['b', FAILED],
      ['c', await doubtful()],
      ['d', await offered('5')],
    ]);
    assert.deepEqual(
      byRank(answers).map(([name]) => name),
      ['d', 'c', 'b', 'a'],
    );
  });

  test('names the ways, but not all of many', async () => {
    assert.equal(
      reasonOf(await fine()),
      'No way to make more was found. We could look everywhere.',
    );
    const open = await look([], (room) => {
      room.signers.set(SOMEBODY, 1);
      room.admin = SOMEBODY;
      room.offers.set('7', '500');
      room.offers.set('8', '500');
    });
    assert.equal(
      reasonOf(open),
      `One key can still sign for the issuer. Its contract obeys ${SHORT}. There are 2 more ways.`,
    );
  });

  test('is there as data too, with what could not be read', async () => {
    const answers = new Map<string, Looked | Error>([
      ['a', await offered('5')],
      ['b', FAILED],
    ]);
    const { news } = compare({}, answers);
    const { tokens, unread } = JSON.parse(listToJson(answers, news, ['AQUA']));
    assert.deepEqual(unread, ['AQUA']);
    assert.deepEqual(tokens[1], { token: 'b', error: 'The network gave no answer' });
    assert.equal(tokens[0].yes, false);
    assert.equal(tokens[0].report.ways[0].words, 'an open offer makes 5 more for 0.5 XLM each');
    assert.deepEqual(tokens[0].news, []);
  });
});

suite('what has changed since the last look', () => {
  const HUNDRED = [{ xlm: '100' }];
  const noteOf = (looked: Looked) => compare({}, new Map([['ROOM', looked]])).notes.ROOM!;
  /** The words, with a mark in front of what matters. */
  function newsSince(before: Note, now: Looked): string[] {
    const { news } = compare({ ROOM: before }, new Map([['ROOM', now]]));
    return news.get('ROOM')!.map(({ bad, words }) => `${bad ? '! ' : ''}${words}`);
  }
  const news = (before: Looked, now: Looked) => newsSince(noteOf(before), now);

  test('is nothing if all is as it was', async () => {
    assert.deepEqual(news(await look(HUNDRED), await look(HUNDRED)), []);
  });

  test('is that more can be made, first of all', async () => {
    const before = await look(HUNDRED);
    const now = await look(HUNDRED, (room) => {
      room.offers.set('7', '500');
      room.supply = '1010';
    });
    assert.deepEqual(news(before, now), [
      '! More can be made now: an open offer makes 500 more for 0.5 XLM each',
      '! There are 10 more',
      '! 100 XLM less say that nobody can make more',
    ]);
    // Somebody has bought all of it. That there are more than before is what one should know.
    const sold = await look([], (room) => (room.supply = '1510'));
    assert.deepEqual(news(now, sold), [
      '! There are 500 more',
      'This is over: an open offer makes 500 more for 0.5 XLM each',
    ]);
  });

  test('is not that an offer has sold a part, or that an issuer with a key makes more', async () => {
    const offers = (amount: string) => look([], (room) => room.offers.set('7', amount));
    assert.deepEqual(news(await offers('500'), await offers('499')), []);
    const open = (supply: string) =>
      look([], (room) => {
        room.signers.set(SOMEBODY, 1);
        room.supply = supply;
      });
    assert.deepEqual(news(await open('1000'), await open('1500')), ['There are 500 more']);
  });

  test('is that somebody may make more than before', async () => {
    const allowed = (amount: string) =>
      look([], (room) => room.allowances.set(SOMEBODY, toUnits(amount)));
    const [few, many] = [await allowed('5'), await allowed('500')];
    const more = `! More can be made now: ${SHORT} may make 500 more, until ledger 5000001`;
    assert.deepEqual(news(few, many), [more]);
    assert.deepEqual(news(many, few), [], 'a part of it was used, or all of it was too much');
    assert.deepEqual(news(many, many), []);
    // Whoever has a key can raise an offer as well.
    const offers = (amount: string) => look([], (room) => room.offers.set('7', amount));
    assert.deepEqual(news(await offers('499'), await offers('500')), [
      '! More can be made now: an open offer makes 500 more for 0.5 XLM each',
    ]);
  });

  test('is that the money does not stay for as long as somebody wants any more', async () => {
    const pot = (days: number) => [{ xlm: '100', days }];
    const [enough, late] = [await ask(100, pot(30)), await ask(100, pot(29))];
    assert.deepEqual([enough.yes, late.yes], [true, false]);
    const [why, ...others] = news(enough, late);
    assert.match(
      why!,
      /^! This speaks against it now: Pot 0 has 100 XLM, but only until \d+ \w+ \d+$/,
    );
    assert.deepEqual(others, []);
    // It says so once, and not every morning from then on.
    assert.deepEqual(news(late, await ask(100, pot(28))), []);
    assert.deepEqual(news(await ask(100, []), await ask(100, pot(90))), [
      '100 XLM more say that nobody can make more',
      'This is over: Nobody has put money on it yet',
    ]);
  });

  test('is not that somebody asks for something else', async () => {
    const [few, many] = [await ask(100, HUNDRED), await ask(200, HUNDRED)];
    assert.deepEqual([few.yes, many.yes], [true, false]);
    assert.deepEqual(news(few, many), []);
    assert.deepEqual(news(many, few), []);
  });

  test('is never "nothing" if the last look was at the other network', async () => {
    const elsewhere = await look([], (room) => {
      Object.assign(room.network, { ...MAINNET, census: COUNT });
      room.signers.set(room.issuer, 1);
    });
    assert.deepEqual(news(await look([]), elsewhere), [
      '! This is about mainnet now. The last look was at testnet, so nothing can be compared',
    ]);
    assert.deepEqual(news(elsewhere, elsewhere), []);
  });

  test('can be told with a note from before 27 December 2026 as well', async () => {
    const { amounts, asked, against, ...old } = noteOf(await ask(200, HUNDRED));
    assert.deepEqual([amounts, asked], [{}, '30 days, 200 XLM']);
    assert.deepEqual(against, { money: 'Only 100 XLM say so for 30 days, not 200' });
    assert.deepEqual(newsSince(old, await ask(200, HUNDRED)), []);
    const offered = await look([], (room) => room.offers.set('7', '500'));
    assert.deepEqual(newsSince(old, offered), [
      '! More can be made now: an open offer makes 500 more for 0.5 XLM each',
      '! 100 XLM less say that nobody can make more',
    ]);
  });

  test('is that there are more than its website promised', async () => {
    const promises = (supply: string) =>
      look([], (room) => {
        const said = { site: 'rooms.example', kind: 'max', readAt: COUNT.readAt } as const;
        const told = {
          token: `ROOM:${room.issuer}`,
          supply,
          locked: true,
          confirmed: true,
          ...said,
        };
        room.network.census = { ...COUNT, promised: [{ ...told, most: '1000' }] };
        room.supply = supply;
      });
    assert.deepEqual(news(await promises('1000'), await promises('1500')), [
      '! Its website promised 1,000 at most, and there are 1,500',
      '! There are 500 more',
    ]);
  });

  test('is the money that came or went, and a promise that broke', async () => {
    const before = await look(HUNDRED);
    assert.deepEqual(news(before, await look([{ xlm: '100', state: 'Broken' }])), [
      '! Somebody has shown a promise of its issuer false',
      '! 100 XLM less say that nobody can make more',
    ]);
    assert.deepEqual(news(before, await look([...HUNDRED, { xlm: '50', funder: SOMEBODY }])), [
      '50 XLM more say that nobody can make more',
    ]);
  });

  test('is that we cannot look everywhere any more', async () => {
    const [young, old] = [await look([]), await look([], (room) => (room.young = false))];
    assert.deepEqual(news(young, old), ['! We cannot look everywhere any more']);
    assert.deepEqual(news(old, young), ['We could look everywhere this time']);
  });

  test('waits for the next time if nobody answers', async () => {
    const { notes } = compare({}, new Map([['ROOM', await look([])]]));
    const failed = compare(notes, new Map([['ROOM', new Error('The network gave no answer')]]));
    assert.equal(failed.news.size, 0);
    assert.deepEqual(failed.notes, notes);
  });
});

test('a long list is read a few at a time, and one failure does not stop the rest', async () => {
  const names = Array.from({ length: 20 }, (_, number) => String(number));
  let [now, most] = [0, 0];
  const heard: string[] = [];
  const answers = await lookAtAll(
    names,
    async (name) => {
      most = Math.max(most, ++now);
      await new Promise((done) => setTimeout(done, name === '0' ? 50 : 1));
      now--;
      if (name === '5') throw new Error('The network gave no answer');
      return `${name} is fine`;
    },
    (name) => heard.push(name),
  );
  assert.equal(most, 3);
  assert.equal(heard.length, 20);
  assert.notEqual(heard[0], '0', 'the first one was slow, and the others did not wait for it');
  assert.deepEqual([...answers.keys()], names, 'the answers are in the order of the list');
  assert.equal(answers.get('4'), '4 is fine');
  assert.ok(answers.get('5') instanceof Error);
});
