/**
 * One sale with a warranty. Whoever has its link sees the terms, as the contract has them, can buy,
 * and later sees who may have the money that stayed back. That a time is over pays nobody. So this
 * page says who the money belongs to, and that it was paid only once the ledger has it.
 */

import { type Asset, Keypair } from '@stellar/stellar-sdk';
import { pretty } from '../../../src/amount.ts';
import { called } from '../../../src/census.ts';
import { inWords as wayInWords } from '../../../src/find.ts';
import { explain, judgeAll } from '../../../src/money.ts';
import type { Answer, Party } from '../../../src/network.ts';
import { type Pot, mostFor } from '../../../src/pot.ts';
import { type Report, inspect, toJson } from '../../../src/report.ts';
import { type Chapter, type Stand, standOf, storyOf } from '../../../src/story.ts';
import { dayAt, momentAt, timeInWords } from '../../../src/time.ts';
import { parseToken } from '../../../src/token.ts';
import {
  type Sale,
  buyUnits,
  readSale,
  settleSale,
  whyNot,
  withdrawUnits,
} from '../../../src/warranty.ts';
import { bar } from '../bars.ts';
import { TEST, newcomer } from '../nets.ts';
import { $, away, copied, el, hold, reading, rewrite, trouble } from '../parts.ts';
import { goTo, receiptAt } from '../places.ts';
import * as drawer from '../token/drawer.ts';
import { paint, say, show } from '../token/photo.ts';
import { row, tokenRow } from '../token/register.ts';
import { askIn } from '../token/signing.ts';
import * as wallet from '../token/wallet.ts';

const net = TEST;
const register = $('#register');
const small = (...words: (string | Node)[]) => el('p', { className: 'small' }, ...words);
const lead = (...words: (string | Node)[]) => el('p', { className: 'lead' }, ...words);

/** While somebody waits, others may take the pot. */
const LOOK_AGAIN = 20_000;

/** The accounts of this visitor, as far as this page has met them. */
const mine = new Set<string>();

const [text = ''] = new URLSearchParams(location.search).keys();
const number = /^\d{1,9}$/.test(text) ? Number(text) : undefined;
let watch: ReturnType<typeof setInterval> | undefined;

if (number === undefined) lobby();
else void open(number);

function lobby(): void {
  show({ neon: 'no vacancy' });
  say('Which sale?');
  register.replaceChildren(searchRow('Which one'));
}

async function open(number: number): Promise<void> {
  clearInterval(watch);
  show({ lit: false });
  say('One moment.');
  $('#serial').replaceChildren(el('b', {}, `No. ${number}`), ' sale on testnet');
  register.replaceChildren(
    row('The deal', el('ol', { className: 'log' }, reading('Asking the contract'))),
  );
  try {
    const sale = await readSale(net, number);
    if (!sale) return await over(number);
    const token = parseToken(String(await net.read(sale.token, 'name')));
    paint(called(token));
    register.replaceChildren(
      dealRow(sale, token),
      row('The token', el('ol', { className: 'log' }, reading('Looking for ways to make more'))),
    );
    const story = storyOf(net, number);
    story.catch(() => {}); // Its row says so. Whether somebody can buy does not depend on it.
    const report = await inspect(net, token);
    tell({ number, sale, token, report, pot: report.pots[sale.pot]!, story });
  } catch (error) {
    failed(error, () => void open(number));
  }
}

interface Deal {
  number: number;
  sale: Sale;
  token: Asset;
  report: Report;
  /** The one that the warranty relies on. */
  pot: Pot;
  story: Promise<Chapter[]>;
  /** What somebody should hear first, because this is not what they had read before. */
  news?: string;
}

function tell(deal: Deal): void {
  const { sale, token, report, pot, story, news } = deal;
  const stand = standOf(sale, pot, report.time);
  const kept = `${pretty(sale.kept)} XLM`;
  const headline: Record<Stand, string> = {
    'for sale': `${pretty(sale.units)} ${called(token)} for ${pretty(sale.price)} XLM.`,
    waiting: `${kept} wait.`,
    broken: `${kept} belong to the buyer.`,
    over: `${kept} belong to the seller.`,
  };
  say(headline[stand]);
  document.title = `${headline[stand]} Dudkey`;
  const taken = pot.state === 'broken';
  show({ ajar: taken || report.ways.length > 0, money: pot.state === 'open', neon: neon(taken) });
  rewrite(
    register,
    ...(stand !== 'for sale' && news ? [row('Too late', lead(news))] : []),
    ...(stand === 'for sale' ? [] : [standRow(deal, stand)]),
    dealRow(sale, token, stand),
    ...(stand === 'for sale' ? [buyRow(deal)] : []),
    potRow(deal),
    tokenRow(net, report),
    laterRow(story),
    ...(stand === 'for sale' ? [backRow(deal)] : []),
    row(
      'Send it',
      copied('A link to this sale. Whoever opens it reads the same terms', location.href),
    ),
    searchRow('Another'),
  );
  if (stand === 'waiting') {
    watch = setInterval(() => {
      if (document.visibilityState === 'visible') void lookAgain(deal);
    }, LOOK_AGAIN);
  }
}

const neon = (taken: boolean) => (taken ? 'vacancy' : 'no vacancy');

/** Changes the page only if something has happened. */
async function lookAgain({ number, sale, pot }: Deal): Promise<void> {
  const [now, still] = await Promise.all([net.now(), readSale(net, number)]).catch(() => []);
  if (!now) return;
  if (!still || now.time >= sale.until) return open(number);
  const token = parseToken(String(await net.read(sale.token, 'name')));
  const report = await inspect(net, token).catch(() => undefined);
  if (report && report.pots[sale.pot]!.state !== pot.state) void open(number);
}

// ---- The terms ----

/** What becomes of the part that stays back. As long as nobody knows how it stands, the terms. */
function restOf({ time, until }: Sale, stand?: Stand): string {
  switch (stand) {
    case 'waiting':
      return `wait until ${momentAt(until)}`;
    case 'broken':
      return 'waited, and belong to the buyer';
    case 'over':
      return `waited for ${timeInWords(time)}, and belong to the seller`;
    default:
      return `wait for ${timeInWords(time)}`;
  }
}

function dealRow(sale: Sale, token: Asset, stand?: Stand): HTMLElement {
  const code = called(token);
  const { units, price, kept, seller, buyer } = sale;
  const now = price - kept;
  const who = buyer ? 'The buyer' : 'You';
  const seen = away(net.link('account', seller), seller);
  seen.className = 'whole';
  return row(
    'The deal',
    lead(
      `${who} ${buyer ? 'paid' : 'pay'} ${pretty(price)} XLM and ${buyer ? 'got' : 'get'} `,
      `${pretty(units)} ${code} at once.`,
    ),
    bar([
      ...(now > 0n
        ? [
            {
              xlm: now,
              words: `${buyer ? 'went' : 'go'} to the seller at once`,
              kind: 'gone' as const,
            },
          ]
        : []),
      { xlm: kept, words: restOf(sale, stand), kind: 'stays' },
    ]),
    el(
      'p',
      {},
      `If somebody takes the pot with a proof in that time, the ${pretty(kept)} XLM go back to `,
      `${buyer ? `the buyer, who keeps the ${code}` : `you, and you keep the ${code}`} as well. `,
      'If nobody does, they go to the seller. That does not say that no more can ever be made.',
    ),
    small('Sold by ', seen, mine.has(seller) ? ', which is you.' : '.'),
  );
}

function potRow({ sale, token, report, pot }: Deal): HTMLElement {
  const code = called(token);
  const { flaw } = judgeAll(report)[sale.pot]!;
  return row(
    'Behind it',
    el(
      'p',
      { className: pot.state === 'open' ? 'amount' : 'amount taken' },
      `${pretty(pot.xlm)} XLM `,
      el('span', {}, `pot ${sale.pot}`),
    ),
    small(
      `They say that there will never be more than ${pretty(pot.most)} ${code}. Whoever has a proof `,
      'that this is false takes them. They are a reward for that proof, and not for the buyer: what ',
      'comes back to a buyer is their own money.',
    ),
    ...(flaw ? [small(`${explain({ number: sale.pot, pot, flaw }, report)}.`)] : []),
  );
}

// ---- Buying ----

/** What a careful buyer should know first. Nothing, if there is nothing against it. */
function risks({ sale, token, report, pot }: Deal): string[] {
  const { ways, complete, allowancesSince, supply } = report;
  const code = called(token);
  const since = allowancesSince.toLocaleString('en');
  return [
    ...ways.map((way) => `More ${code} can be made: ${wayInWords(way)}`),
    ...(complete ? [] : [`An allowance from before ledger ${since} may still be alive`]),
    ...(pot.most > mostFor(supply)
      ? [explain({ number: sale.pot, pot, flaw: 'above' }, report)]
      : []),
  ];
}

/** What a buyer allows for, after having read it here, and what still speaks against the pot then. */
function judged({ sale, report, pot }: Deal) {
  const usual = mostFor(report.supply);
  const most = pot.most > usual ? pot.most : usual;
  return { most, flaw: judgeAll(report, { time: sale.time, most })[sale.pot]!.flaw };
}

const FASTER = 'Somebody else was faster and has bought these. You have paid nothing.';

/** What a buyer agrees to. If any of it changes, they have to read it again. */
function facts(deal: Deal): string {
  const { sale, report, pot } = deal;
  const isRoomy = pot.most > mostFor(report.supply);
  return toJson([sale, pot, report.ways, report.complete, isRoomy, judged(deal).flaw]);
}

function buyRow(deal: Deal): HTMLElement {
  const { number, sale, report, pot, token, news = '' } = deal;
  const { most, flaw } = judged(deal);
  if (flaw) {
    const why = explain({ number: sale.pot, pot, flaw }, report);
    return row(
      'Your turn',
      el('p', { className: 'lead careful' }, 'Nobody can buy this now.'),
      small(`${why}. ${news && 'Nothing was paid.'}`),
    );
  }
  const against = risks(deal);
  const known = el('input', { type: 'checkbox' });
  const place = el('div', { className: 'place' });
  const said = el('p', { className: 'small', role: 'status' }, news);
  const byWallet = el('button', { className: 'arrow', type: 'button' }, 'Buy with my wallet');
  const byTap = el(
    'button',
    { className: 'arrow quiet', type: 'button' },
    'Buy with free test money',
  );
  const buy = async (find: () => Promise<Party>) => {
    const free = hold(byWallet, byTap);
    said.textContent = 'One moment.';
    let buyer: Party | undefined;
    try {
      if (against.length > 0 && !known.checked) throw new Error('Tick the box first');
      buyer = await find();
      // The page may have been open for hours.
      const [now, again] = await Promise.all([readSale(net, number), inspect(net, token)]);
      if (!now) throw new Error('The seller has taken it back');
      if (now.buyer) throw new Error('Somebody has bought it already');
      const fresh = { ...deal, sale: now, report: again, pot: again.pots[now.pot]! };
      if (facts(fresh) !== facts(deal)) {
        const news = 'Something has changed since you read this. Nothing was paid. Read it again.';
        return tell({ ...fresh, news });
      }
      must(await net.call(buyer, buyUnits(net, number, buyer.address, most)));
      mine.add(buyer.address);
      await open(number);
    } catch (error) {
      // An answer that got lost can mean that this visitor has bought them, so that one stays.
      const isOut = 'hash' in (error as Error);
      const now = isOut ? undefined : await readSale(net, number).catch(() => undefined);
      if (now?.buyer && now.buyer !== buyer?.address)
        return tell({ ...deal, sale: now, news: FASTER });
      said.replaceChildren(...trouble(error, 'Nothing was paid.'));
      free();
    }
  };
  byWallet.onclick = () =>
    void buy(async () => {
      const address = await wallet.withMoney(net, (what) => (said.textContent = what));
      const what = `You pay ${pretty(sale.price)} XLM. ${pretty(sale.kept)} of them stay with the contract for ${timeInWords(sale.time)}.`;
      const tell = (now: string) => (said.textContent = now);
      return { address, keys: [], ask: askIn(place, net, what, tell) };
    });
  // Somebody without a wallet can try it too. The page makes an account and forgets it.
  byTap.onclick = () => void buy(() => newcomer(net));
  return row(
    'Your turn',
    ...(against.length > 0
      ? [
          el('ul', { className: 'rules' }, ...against.map((why) => el('li', {}, `${why}.`))),
          el(
            'label',
            { className: 'risk' },
            known,
            'I know that, and want to buy it all the same.',
          ),
        ]
      : [
          small(
            `We found no way to make more ${called(token)}. Nobody can buy this after `,
            `${dayAt(pot.ends - sale.time)}, because the pot has to outlast the warranty.`,
          ),
        ]),
    el('p', { className: 'choices' }, byWallet, byTap),
    place,
    said,
  );
}

/** The seller can take back what nobody has bought. */
function backRow({ number, sale, token }: Deal): HTMLElement {
  const { holder } = drawer.look(net, token);
  const key = holder ? Keypair.fromSecret(holder) : undefined;
  const own = key?.publicKey() === sale.seller ? key : undefined;
  return row(
    'Your sale?',
    act(
      'As long as nobody has bought it, the seller can take it back.',
      'Take it back',
      async (place, tell) => {
        const address = own?.publicKey() ?? (await wallet.connect(net, tell));
        if (address !== sale.seller) throw new Error('This wallet is not the seller');
        const what = `You get your ${pretty(sale.units)} ${called(token)} back.`;
        const ask = askIn(place, net, what, tell);
        const seller = own ? { address, keys: [own] } : { address, keys: [], ask };
        must(await net.call(seller, withdrawUnits(net, number)));
        await open(number);
      },
    ),
  );
}

// ---- After somebody has bought ----

function standRow({ number, sale, pot, report }: Deal, stand: Stand): HTMLElement {
  const { until, kept, buyer } = sale;
  const xlm = `${pretty(kept)} XLM`;
  const you = buyer && mine.has(buyer) ? ' You are the buyer.' : '';
  if (stand === 'waiting') {
    const clock = el('b', { role: 'timer' });
    // The ledger's clock counts, and not the one of this computer.
    const end = Date.now() + (until - report.time) * 1000;
    const tick = () => {
      if (!clock.isConnected) return;
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      clock.textContent = timeLeft(left);
      if (left > 0) setTimeout(tick, 1000);
      else void open(number);
    };
    setTimeout(tick);
    return row(
      'How it stands',
      lead(`${xlm} wait until ${momentAt(until)}.`, you),
      el('p', {}, 'Time left: ', clock),
      small(
        `If somebody takes pot ${sale.pot} with a proof before that second, they belong to the buyer. `,
        'If nobody does, they belong to the seller. Until then nobody can have them.',
      ),
    );
  }
  const words =
    stand === 'broken'
      ? `Somebody took the pot with a proof on ${momentAt(pot.broken!.at)}, before the time was over.`
      : `When the time was over, on ${momentAt(until)}, nobody had taken the pot with a proof.`;
  return row(
    'How it stands',
    lead(`${words} So the ${xlm} belong to the ${stand === 'broken' ? 'buyer' : 'seller'}.`, you),
    act(
      'They have not been paid out yet. Anybody can ask the contract to do that, and pays the fee.',
      'Pay them out',
      async () => {
        const { hash } = must(await net.call(await newcomer(net), settleSale(net, number)));
        goTo(receiptAt(hash!));
      },
    ),
  );
}

const WHAT: Record<Chapter['what'], string> = {
  offered: 'Put up for sale',
  bought: 'Bought',
  settled: 'Paid out',
  withdrawn: 'Taken back by the seller',
};

const chapters = (story: Chapter[]): HTMLElement =>
  el(
    'ol',
    { className: 'log' },
    ...story.map(({ what, transaction, time, held }) => {
      const to = held === undefined ? '' : held ? ' to the seller' : ' to the buyer';
      const when = momentAt(Date.parse(time) / 1000);
      return el(
        'li',
        {},
        el('span', {}, `${WHAT[what]}${to}, ${when}`),
        away(receiptAt(transaction), 'receipt'),
      );
    }),
  );

const KEPT = 'The network keeps this list for about a week.';
const TOO_LATE = 'That was more than a week ago, and the network keeps no longer list.';

/** The story comes when it comes. Everything else on this page works without it. */
function laterRow(story: Promise<Chapter[]>): HTMLElement {
  const place = el('div', {}, el('ol', { className: 'log' }, reading('Asking what happened')));
  story.then(
    (story) => place.replaceChildren(story.length > 0 ? chapters(story) : small(TOO_LATE)),
    () => place.replaceChildren(small('Nobody could tell us right now. All else here is true.')),
  );
  return row('What happened', place);
}

/** The contract has nothing under this number any more, or never had. */
async function over(number: number): Promise<void> {
  const story = await storyOf(net, number);
  const last = story.at(-1);
  if (last?.what === 'settled') {
    show({ ajar: !last.held, money: last.held === true, neon: neon(!last.held) });
    say(`Paid out to the ${last.held ? 'seller' : 'buyer'}.`);
  } else if (last?.what === 'withdrawn') {
    show({ neon: 'no vacancy' });
    say('The seller took it back.');
  } else {
    show({ neon: 'vacancy' });
    say('We cannot find that sale.');
  }
  const words = last
    ? 'This sale is over, and the contract has forgotten it. This is what the network still knows:'
    : 'Either there never was one with this number, or it ended more than a week ago, and the ' +
      'network keeps no longer list than that. We do not guess what became of it. If you have the ' +
      'number of a transaction, its receipt still says who got how much.';
  rewrite(
    register,
    row('The deal', el('p', {}, words)),
    ...(last ? [row('What happened', chapters(story), small(KEPT))] : []),
    searchRow('Another'),
  );
}

// ---- Pieces ----

function failed(error: unknown, again: () => void): void {
  say('Nobody could look.');
  const button = el('button', { className: 'arrow', type: 'button' }, 'Look again');
  button.onclick = again;
  rewrite(
    register,
    row('Sorry', lead(`${(error as Error).message}.`), el('p', { className: 'choices' }, button)),
    searchRow('Another'),
  );
}

/** One thing to do, and why it did not work, if it did not. */
function act(
  words: string,
  name: string,
  task: (place: HTMLElement, tell: (what: string) => void) => Promise<void>,
): HTMLElement {
  const place = el('div', { className: 'place' });
  const said = el('p', { className: 'small', role: 'status' });
  const press = el('button', { className: 'arrow quiet', type: 'button' }, name);
  press.onclick = async () => {
    const free = hold(press);
    said.textContent = 'One moment.';
    try {
      await task(place, (what) => (said.textContent = what));
    } catch (error) {
      said.replaceChildren(...trouble(error));
      free();
    }
  };
  return el('div', {}, el('p', { className: 'choices' }, words, press), place, said);
}

function must(answer: Answer): Answer {
  if (!answer.ok) throw new Error(whyNot(answer));
  return answer;
}

function timeLeft(seconds: number): string {
  if (seconds >= 2 * 86_400) return `${Math.floor(seconds / 86_400)} days`;
  const [hours, minutes] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60];
  const rest = String(seconds % 60).padStart(2, '0');
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${rest}`;
  return `${minutes}:${rest}`;
}

function searchRow(label: string): HTMLElement {
  const input = el('input', { name: 'sale', inputMode: 'numeric', autocomplete: 'off' });
  const button = el('button', { className: 'arrow', type: 'submit' }, 'Look');
  const said = el('p', { className: 'small duds', role: 'status' });
  const form = el(
    'form',
    {},
    el('label', {}, 'The number of a sale', el('span', { className: 'line' }, input, button)),
    said,
  );
  form.onsubmit = (event) => {
    event.preventDefault();
    const wanted = /\d+/.exec(input.value)?.[0];
    if (wanted) location.search = wanted;
    else said.textContent = 'A sale has a number, such as 28.';
  };
  return row(label, form);
}
