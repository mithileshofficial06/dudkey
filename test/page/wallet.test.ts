/**
 * A visitor with a wallet. They lock a token, put money on it, buy some, sell some, and win a pot,
 * and each time the page has to say what became of it. Afterwards we ask the ledger. Another one
 * loses the page twice while they lock a token, and has to find everything as it was. The token of
 * the third one is so old that nobody can know of every allowance, and they start before midnight.
 *
 * The wallet is a stand-in. It answers the page the way the extension Varial 5.55 does, so this
 * tries our side of the talk and not Varial itself. It runs on testnet, with `LIVE=1`.
 */

import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import {
  Asset,
  Keypair,
  Networks,
  Operation,
  type Transaction,
  TransactionBuilder,
} from '@stellar/stellar-sdk';
import type { BrowserContext, Locator, Page, Route } from 'playwright-core';
import { toUnits } from '../../src/amount.ts';
import { dayAt } from '../../src/census.ts';
import { type Page as HorizonPage, getJson } from '../../src/horizon.ts';
import { Net, TESTNET, own, sleep } from '../../src/network.ts';
import { openPot, readPots } from '../../src/pot.ts';
import { lockFromTheStart, makeToken, must } from '../../src/rooms.ts';
import { issuerOf, parseToken } from '../../src/token.ts';
import { offerUnits, readSale } from '../../src/warranty.ts';
import { LAPTOP, LIVE, address, visit } from './guest.ts';

interface Wallet {
  key: Keypair;
  /** The passphrase of the network that its owner has chosen. */
  network: string;
  locked: boolean;
  /** Whether its owner says no when it asks them. */
  refuses: boolean;
  /** How often they said yes. */
  signed: number;
  /** What happens once while they still look at a transaction. */
  meanwhile?: (() => Promise<unknown>) | undefined;
}

interface Question {
  type: string;
  transactionXdr: string;
  networkPassphrase: string;
}

async function answer(
  wallet: Wallet,
  { type, transactionXdr, networkPassphrase }: Question,
): Promise<object> {
  const no = (code: number, message: string) => ({ apiError: { code, message }, error: message });
  switch (type) {
    case 'REQUEST_CONNECTION_STATUS':
      return { isConnected: true };
    case 'REQUEST_ACCESS':
      return wallet.locked
        ? { publicKey: '', ...no(-1, 'The wallet is locked. Unlock Varial and try again.') }
        : { publicKey: wallet.key.publicKey() };
    case 'REQUEST_NETWORK_DETAILS':
      return { networkDetails: { networkPassphrase: wallet.network } };
    case 'SUBMIT_TRANSACTION': {
      if (wallet.refuses) return no(-4, 'The user rejected this request.');
      const { meanwhile } = wallet;
      wallet.meanwhile = undefined;
      await meanwhile?.();
      const transaction = TransactionBuilder.fromXdr(transactionXdr, networkPassphrase);
      transaction.sign(wallet.key);
      wallet.signed += 1;
      return { signedTransaction: transaction.toXdr(), signerAddress: wallet.key.publicKey() };
    }
    default:
      return no(-1, `This stand-in does not know ${type}`);
  }
}

/** Puts the stand-in where the extension would listen. The misspelt name is theirs. */
async function give(context: BrowserContext, wallet: Wallet): Promise<void> {
  await context.exposeFunction('askWallet', (asked: Question) => answer(wallet, asked));
  await context.addInitScript(() => {
    const { askWallet } = window as unknown as { askWallet: (asked: object) => Promise<object> };
    addEventListener('message', async ({ source, data }) => {
      if (source !== window || data?.source !== 'FREIGHTER_EXTERNAL_MSG_REQUEST') return;
      const said = await askWallet(data);
      const about = { source: 'FREIGHTER_EXTERNAL_MSG_RESPONSE', messagedId: data.messageId };
      postMessage({ ...about, ...said }, location.origin);
    });
  });
}

const newWallet = (): Wallet => ({
  key: Keypair.random(),
  network: Networks.TESTNET,
  locked: false,
  refuses: false,
  signed: 0,
});

/** What the tests press and read on a page. */
const on = (page: Page) => ({
  button: (name: string) => page.getByRole('button', { name, exact: true }),
  headline: (words: string) => page.locator('#headline').getByText(words).waitFor(),
  says: (words: string) => page.getByText(words).first().waitFor(),
});

/**
 * Signs until something is `done`. Somebody else can be faster at the same contract, and then the
 * page has to ask once more.
 */
async function sign(page: Page, done: Locator): Promise<void> {
  const button = page.locator('button:enabled', { hasText: 'Sign with Varial' });
  for (let times = 0; times < 5; times++) {
    await button.click();
    await done.or(button).first().waitFor();
    if (await done.isVisible()) return;
  }
  throw new Error('The page asks again and again');
}

const pageOf = (token: Asset) =>
  new URL(`token/?${token.getCode()}-${token.getIssuer()}&testnet`, address).href;

/** Presses it as soon as it is there: if the issuer does not have enough for the pot. */
const addMoney = (page: Page) =>
  void on(page)
    .button('Add free test money')
    .click()
    .catch(() => {});

/** The page makes a token and hands the wallet a key to it. Then only the signature is missing. */
async function readyToLock(page: Page, code: string): Promise<Asset> {
  const { button, headline } = on(page);
  await page.goto(new URL('token/', address).href);
  await page.getByLabel('What to call it').fill(code);
  await button('Make it').click();
  await headline(`More ${code} can be made`);
  await page.getByLabel('My wallet').check();
  await page.getByLabel(`Type ${code} to go on`).fill(code);
  await button('Lock it for good').click();
  addMoney(page);
  await button('Sign with Varial').waitFor();
  return parseToken(new URL(page.url()).search.slice(1).split('&')[0]!);
}

/** Its next transaction reaches the network. Then the line is cut, and the page is gone. */
async function losePage(page: Page, act: () => Promise<void>): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>();
  let isCut = false;
  const cut = async (route: Route) => {
    if (isCut) return route.abort();
    if (!route.request().postData()?.includes('"sendTransaction"')) return route.fallback();
    isCut = true;
    await route.fetch();
    resolve();
  };
  await page.route('**/*', cut);
  await act();
  await promise;
  await page.goto('about:blank');
  await page.unroute('**/*', cut);
}

/** Horizon's true answer about the offers of an issuer, and one more. */
async function withOffer(route: Route, token: Asset): Promise<void> {
  const response = await route.fetch();
  const answer = await response.json();
  answer._embedded.records.push({
    id: '1',
    selling: { asset_code: token.getCode(), asset_issuer: token.getIssuer() },
    buying: { asset_type: 'native' },
    amount: '5.0000000',
    price: '2.0000000',
  });
  await route.fulfill({ response, json: answer });
}

/** Its true answer about how many there are, and one more. */
async function withOneMore(route: Route): Promise<void> {
  const response = await route.fetch();
  const answer = await response.json();
  const { balances } = answer._embedded.records[0];
  balances.authorized = String(Number(balances.authorized) + 1);
  await route.fulfill({ response, json: answer });
}

/** Its true answer about the first days of an account, but years earlier. */
async function longAgo(route: Route): Promise<void> {
  const response = await route.fetch();
  const answer = await response.json();
  answer._embedded.records[0].id = '1';
  await route.fulfill({ response, json: answer });
}

/** What the network says, a day later. */
async function tomorrow(route: Route): Promise<void> {
  const response = await route.fetch().catch(() => undefined);
  // The page asks the next server then.
  if (!response?.ok()) return route.abort();
  const answer = await response.json();
  const { latestLedgerCloseTime: time } = answer.result ?? {};
  if (time) answer.result.latestLedgerCloseTime = String(Number(time) + 86_400);
  await route.fulfill({ response, json: answer });
}

/** Signs what the page gives them to take along, and sends it without telling the page. */
async function signElsewhere(net: Net, page: Page, { key }: Wallet): Promise<void> {
  const text = await page.getByLabel('Take this along and sign it').inputValue();
  const transaction = TransactionBuilder.fromXdr(text, Networks.TESTNET) as Transaction;
  transaction.sign(key);
  await net.server.sendTransaction(transaction);
  while (!(await net.landed(transaction))) await sleep(1000);
}

/** How many transactions the issuer has sent so far. */
async function sentBy(net: Net, issuer: string): Promise<number> {
  const url = `${net.network.horizon}/accounts/${issuer}/transactions?order=desc&limit=50`;
  const { _embedded } = await getJson<HorizonPage<{ source_account: string }>>(url);
  return _embedded.records.filter(({ source_account }) => source_account === issuer).length;
}

suite('a visitor with a wallet, on testnet', { skip: !LIVE }, () => {
  test('locks, backs, buys, sells and wins', () =>
    visit('wallet', LAPTOP, async (page) => {
      const net = new Net(TESTNET);
      const wallet = newWallet();
      const visitor = wallet.key.publicKey();
      await give(page.context(), wallet);
      const { button, headline, says } = on(page);
      const words = (what: string) => page.getByText(what).first();
      const payer = own(Keypair.random());
      await net.fund(payer.address);

      const token = await readyToLock(page, 'HANDED');
      await button('Sign with Varial').click();
      await says('HANDED is locked for good.');
      assert.equal(wallet.signed, 1, 'the page asked for more than one signature');

      // Every no comes in words, and the last one before a yes leaves the question open.
      await page.getByText('Or put money of your own on it').click();
      await page.getByLabel('XLM on it').fill('10');
      wallet.network = Networks.PUBLIC;
      await button('Pay with my wallet').click();
      await says('The wallet is on another network. Switch it to testnet');
      wallet.network = Networks.TESTNET;
      wallet.locked = true;
      await button('Pay with my wallet').click();
      await says('The wallet is locked. Unlock Varial and try again');
      wallet.locked = false;
      const sum = page.getByLabel('XLM on it');
      await button('Pay with my wallet').click();
      await says('You pay 10 XLM into the pot.');
      assert.ok(await sum.isDisabled(), 'the form can say something else than what gets signed');
      await button('Do not sign').click();
      await says('Nobody signed, so nothing was changed');
      assert.ok(await sum.isEnabled());
      // Whoever has taken it along does not need the page any more. So this no is not the last word.
      await button('Pay with my wallet').click();
      await button('Sign it elsewhere').click();
      await button('Do not sign').click();
      await says(
        'We do not wait any longer. Whoever has it can still sign and send it for an hour',
      );
      const its = page.getByRole('link', { name: 'its receipt' });
      assert.match((await its.getAttribute('href'))!, /receipt\/\?[0-9a-f]{64}/);
      wallet.refuses = true;
      await button('Pay with my wallet').click();
      await button('Sign with Varial').click();
      await says('Nothing was signed');
      wallet.refuses = false;
      await sign(page, words('10 XLM are in pot 1 now.'));
      const pots = await readPots(net, token);
      assert.deepEqual([pots[1]!.funder, pots[1]!.refundTo], [visitor, visitor]);
      assert.equal(pots[1]!.xlm, toUnits('10'));

      // The pot needs the contract of a token, and nobody has turned that of this one on. So there
      // are two things to sign, and each time the page has to say which one it is.
      const { token: older } = await lockFromTheStart(net, payer, 'OLDER');
      await page.goto(pageOf(older));
      await page.getByLabel('XLM on it').fill('10');
      await button('Pay with my wallet').click();
      await says('nobody has turned that on yet');
      await sign(page, words('You pay 10 XLM into the pot.'));
      // That one they sign and send in another place, and then they press the wrong button here. The
      // page has not heard of it by then. It must not say that nothing was paid.
      let pressed = false;
      const deaf = (route: Route) =>
        pressed || !route.request().postData()?.includes('"getTransaction"')
          ? route.fallback()
          : route.abort();
      await page.route('**/*', deaf);
      await button('Sign it elsewhere').click();
      await signElsewhere(net, page, wallet);
      const no = button('Do not sign').click();
      pressed = true;
      await no;
      await says('10 XLM are in pot 0 now.');
      await page.unroute('**/*', deaf);
      assert.equal((await readPots(net, older))[0]!.funder, visitor);
      await page.goto(pageOf(token));

      // Somebody else sells, and the wallet buys.
      await page.getByText('10 minutes').click();
      await button('Sell from the account that has all HANDED').click();
      await headline('100 HANDED for 50 XLM.');
      const bought = Number(new URL(page.url()).search.slice(1));
      // Horizon tells of an offer that was not there when they read the page. Nobody signs blindly.
      const signedSoFar = wallet.signed;
      const isOffers = (url: URL) => url.pathname === `/accounts/${issuerOf(token)}/offers`;
      await page.route(isOffers, (route) => withOffer(route, token));
      await button('Buy with my wallet').click();
      await says('Something has changed since you read this. Nothing was paid. Read it again.');
      await says('More HANDED can be made: an open offer makes 5 more for 2 XLM each.');
      assert.equal(wallet.signed, signedSoFar);
      await page.unroute(isOffers);
      await page.reload();
      // Or that there are more than the pot allows for. Then anybody can win it, also before they buy.
      const isCount = (url: URL) => url.pathname === '/assets';
      await button('Buy with my wallet').waitFor();
      await page.route(isCount, withOneMore);
      await button('Buy with my wallet').click();
      await says('Nobody can buy this now.');
      await says(
        'it allows for 1,000,000 HANDED, and there are 1,000,001 already. Nothing was paid.',
      );
      assert.equal(wallet.signed, signedSoFar);
      await page.unroute(isCount);
      await page.reload();
      await button('Buy with my wallet').click();
      await sign(page, page.locator('#headline').getByText('40 XLM wait.'));
      await says('You are the buyer.');
      assert.equal((await readSale(net, bought))!.buyer, visitor);

      // Another token promises an end too. But the wallet will have an old key to it.
      const broken = await makeToken(net, payer, 'BROKEN');
      const terms = { funder: payer.address, refundTo: payer.address, most: toUnits('1000000') };
      const ends = (await net.now()).time + 86_400;
      const bet = openPot(net, broken.token, { ...terms, xlm: toUnits('20'), ends });
      must('A pot on BROKEN', await net.call(payer, bet));

      // Now the wallet has some of its own to sell. While it still looks at the transaction somebody
      // else sells something, and gets the number that this sale would have had.
      const lot = { units: toUnits('5'), price: toUnits('50'), kept: toUnits('40'), time: 600 };
      const faster = { seller: broken.holder.publicKey(), pot: 0, ...lot };
      wallet.meanwhile = async () =>
        must(
          'Another sale',
          await net.call(own(broken.holder), offerUnits(net, broken.token, faster)),
        );
      await page.goto(pageOf(token));
      await page.getByLabel('How many HANDED').fill('25');
      await page.getByText('10 minutes').click();
      await says('The buyers rely on pot 0, with 100 XLM.');
      // The form names a pot, and then a larger one appears. The seller has to hear that first.
      const larger = openPot(net, token, { ...terms, xlm: toUnits('200'), ends });
      must('A larger pot on HANDED', await net.call(payer, larger));
      const signedBefore = wallet.signed;
      await button('Sell with my wallet').click();
      await says(
        'The buyers would rely on another pot now, see above. Press again if that is fine',
      );
      await says('The buyers rely on pot 2, with 200 XLM.');
      assert.equal(wallet.signed, signedBefore);
      await button('Sell with my wallet').click();
      await says('pot 2 with 200 XLM stands behind it');
      await sign(page, words('Please sign once more.'));
      await sign(page, page.locator('#headline').getByText('25 HANDED for 50 XLM.'));
      const offered = Number(new URL(page.url()).search.slice(1));
      const { seller, pot } = (await readSale(net, offered))!;
      assert.deepEqual([seller, pot], [visitor, 2]);
      await button('Take it back').click();
      await sign(page, page.locator('#headline').getByText('The seller took it back.'));
      assert.equal(await readSale(net, offered), undefined);

      wallet.key = broken.coSigner;
      await page.goto(pageOf(broken.token));
      await button('Take it with my wallet').click();
      await sign(page, words('The 20 XLM of pot 0 are yours.'));
      const [taken] = await readPots(net, broken.token);
      assert.deepEqual(
        [taken!.state, taken!.broken!.finder, taken!.broken!.how],
        ['broken', broken.coSigner.publicKey(), 'issuer'],
      );
    }));

  test('finds what is done already, and pays only once, however often the page is lost', () =>
    visit('halfway', LAPTOP, async (page) => {
      const net = new Net(TESTNET);
      const wallet = newWallet();
      await give(page.context(), wallet);
      const has = async (tab: Page, receipts: RegExp[]) => {
        for (const what of receipts) {
          await tab.locator('.log li').filter({ hasText: what }).getByRole('link').waitFor();
        }
      };

      const token = await readyToLock(page, 'HALFWAY');
      // Somebody with an old key lets in another one of their own, while the wallet still looks at
      // the transaction. So the old keys go off, and the new one is not alone.
      const stranger = Keypair.random().publicKey();
      const signer = { ed25519PublicKey: stranger, weight: 1 };
      wallet.meanwhile = async () => {
        const thief = Keypair.random();
        await net.fund(thief.publicKey());
        // They pay for it themselves. So the transaction in the wallet stays good.
        const payer = { address: thief.publicKey(), keys: [thief, wallet.key] };
        const letIn = Operation.setOptions({ source: issuerOf(token), signer });
        must('A stranger', await net.send(payer, [letIn]));
      };
      let sent = await sentBy(net, issuerOf(token));
      /** Comes back once the ledger has the last one, and has to find it although it never heard. */
      const back = async (receipts: RegExp[]) => {
        while ((await sentBy(net, issuerOf(token))) === sent) await sleep(1000);
        sent += 1;
        await page.goto(pageOf(token));
        await on(page).says('Locking was interrupted here.');
        await has(page, receipts);
      };
      const goOn = () => on(page).button('Finish it').click();
      const swap = /Old keys off/;
      const alone = /Keys off that somebody had just added/;
      const clean = /Allowance taken back/;
      const pot = /100 XLM in the pot/;
      await losePage(page, () => on(page).button('Sign with Varial').click());
      await back([swap]);
      await losePage(page, goOn);
      await back([swap, alone]);
      await losePage(page, goOn);
      await back([swap, alone, clean]);
      await losePage(page, goOn);
      await back([swap, alone, clean, pot]);

      // The last step, in two tabs. The second one finds nothing left to do, and that is no fault.
      const other = await page.context().newPage();
      await other.goto(pageOf(token));
      await on(other).button('Finish it').click();
      await on(other).says('HALFWAY is locked for good.');
      await goOn();
      await on(page).says('HALFWAY is locked for good.');
      for (const tab of [page, other]) {
        await has(tab, [swap, alone, clean, pot, /new key turned itself/]);
      }
      assert.equal(
        (await net.account(issuerOf(token)))!.signers.some(({ key }) => key === stranger),
        false,
      );

      const pots = await readPots(net, token);
      assert.deepEqual([pots.length, pots[0]!.xlm], [1, toUnits('100')]);
      assert.equal(wallet.signed, 1, 'the wallet had to sign again');
    }));

  // Where they are, it is another day than on the clock of the network.
  const timezoneId = new Date().getUTCHours() < 11 ? 'Etc/GMT+12' : 'Pacific/Kiritimati';
  const FAR_AWAY = { ...LAPTOP, options: { ...LAPTOP.options, timezoneId } };

  test('hears until when the money stays, and that an old allowance may still be alive', () =>
    visit('old', FAR_AWAY, async (page) => {
      const { button, headline, says } = on(page);
      await page.goto(new URL('token/', address).href);
      await page.getByLabel('What to call it').fill('OLDIE');
      await button('Make it').click();
      await headline('More OLDIE can be made');
      const token = parseToken(new URL(page.url()).search.slice(1).split('&')[0]!);
      const issuer = issuerOf(token);
      await page.route((url) => url.pathname === `/accounts/${issuer}/operations`, longAgo);
      await page.reload();
      await says('We cannot see allowances from before ledger');

      const deed = page.locator('.deed');
      const dayIn = (words: string) => /until (\d+ \w+ \d+)/.exec(words)?.[1];
      const agreed = dayIn(await deed.innerText());
      await page.getByLabel('Type OLDIE to go on').fill('OLDIE');
      await page.route(
        ({ href }) => TESTNET.rpc.some((server) => href.startsWith(server)),
        tomorrow,
      );
      await button('Lock it for good').click();
      const changed = page.getByText('The day has changed since you opened this.');
      await changed.waitFor();
      const later = dayIn(await changed.innerText());
      assert.notEqual(later, agreed);
      assert.equal(dayIn(await deed.innerText()), later);

      await button('Lock it for good').click();
      addMoney(page);
      await says('But an old allowance may still be alive, and then somebody can make more OLDIE.');
      const [pot] = await readPots(new Net(TESTNET), token);
      assert.equal(dayAt(pot!.ends), later, 'the money stays until another day');
      await says(`It stays until ${later} at least.`);
    }));
});
