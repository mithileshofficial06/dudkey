/**
 * A visitor with a wallet. They lock a token, put money on it, buy some, sell some, and win a pot,
 * and each time the page has to say what became of it. Afterwards we ask the ledger.
 *
 * The wallet is a stand-in. It answers the page the way the extension Varial 5.55 does, so this
 * tries our side of the talk and not Varial itself. It runs on testnet, with `LIVE=1`.
 */

import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import { Asset, Keypair, Networks, TransactionBuilder } from '@stellar/stellar-sdk';
import type { BrowserContext } from 'playwright-core';
import { toUnits } from '../../src/amount.ts';
import { Net, TESTNET, own } from '../../src/network.ts';
import { openPot, readPots } from '../../src/pot.ts';
import { makeToken, must } from '../../src/rooms.ts';
import { readSale } from '../../src/warranty.ts';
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
}

interface Question {
  type: string;
  transactionXdr: string;
  networkPassphrase: string;
}

function answer(wallet: Wallet, { type, transactionXdr, networkPassphrase }: Question): object {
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

suite('a visitor with a wallet, on testnet', { skip: !LIVE }, () => {
  test('locks, backs, buys, sells and wins, with one signature for each', () =>
    visit('wallet', LAPTOP, async (page) => {
      const net = new Net(TESTNET);
      const wallet: Wallet = {
        key: Keypair.random(),
        network: Networks.TESTNET,
        locked: false,
        refuses: false,
        signed: 0,
      };
      const visitor = wallet.key.publicKey();
      await give(page.context(), wallet);
      const button = (name: string) => page.getByRole('button', { name, exact: true });
      const headline = (words: string) => page.locator('#headline').getByText(words).waitFor();
      const says = (words: string) => page.getByText(words).first().waitFor();
      const pageOf = (token: Asset) =>
        new URL(`token/?${token.getCode()}-${token.getIssuer()}&testnet`, address).href;

      // The page makes the token, hands the wallet a key to it, and the wallet signs the lock.
      await page.goto(new URL('token/', address).href);
      await page.getByLabel('What to call it').fill('HANDED');
      await button('Make it').click();
      await headline('More HANDED can be made');
      await page.getByLabel('My wallet').check();
      await page.getByLabel('Type HANDED to go on').fill('HANDED');
      await button('Lock it for good').click();
      // Only if the account of the issuer does not have enough for the pot.
      void button('Add free test money')
        .click()
        .catch(() => {});
      await button('Sign with Varial').click();
      await says('HANDED is locked for good.');
      assert.equal(wallet.signed, 1, 'the page asked for more than one signature');
      const token = new Asset('HANDED', new URL(page.url()).search.slice(1, -8).split('-')[1]);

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
      await button('Pay with my wallet').click();
      await button('Do not sign').click();
      await says('Nobody signed, so nothing was changed');
      wallet.refuses = true;
      await button('Pay with my wallet').click();
      await button('Sign with Varial').click();
      await says('Nothing was signed');
      wallet.refuses = false;
      await button('Sign with Varial').click();
      await says('10 XLM are in pot 1 now.');
      const pots = await readPots(net, token);
      assert.deepEqual([pots[1]!.funder, pots[1]!.refundTo], [visitor, visitor]);
      assert.equal(pots[1]!.xlm, toUnits('10'));

      // Somebody else sells, and the wallet buys.
      await page.getByText('10 minutes').click();
      await button('Sell from the account that has all HANDED').click();
      await headline('100 HANDED for 50 XLM.');
      const bought = Number(new URL(page.url()).search.slice(1));
      await button('Buy with my wallet').click();
      await button('Sign with Varial').click();
      await headline('40 XLM wait.');
      await says('You are the buyer.');
      assert.equal((await readSale(net, bought))!.buyer, visitor);

      // Now it has some of its own to sell, and changes its mind.
      await page.goto(pageOf(token));
      await page.getByLabel('How many HANDED').fill('25');
      await page.getByText('10 minutes').click();
      await button('Sell with my wallet').click();
      await button('Sign with Varial').click();
      await headline('25 HANDED for 50 XLM.');
      const offered = Number(new URL(page.url()).search.slice(1));
      assert.equal((await readSale(net, offered))!.seller, visitor);
      await button('Take it back').click();
      await button('Sign with Varial').click();
      await headline('The seller took it back.');
      assert.equal(await readSale(net, offered), undefined);

      // Another token promises an end too. But the wallet has an old key to it.
      const payer = own(Keypair.random());
      await net.fund(payer.address);
      const broken = await makeToken(net, payer, 'BROKEN');
      const terms = { funder: payer.address, refundTo: payer.address, most: toUnits('1000000') };
      const ends = (await net.now()).time + 86_400;
      const bet = openPot(net, broken.token, { ...terms, xlm: toUnits('20'), ends });
      must('A pot on BROKEN', await net.call(payer, bet));
      wallet.key = broken.coSigner;
      await page.goto(pageOf(broken.token));
      await button('Take it with my wallet').click();
      await button('Sign with Varial').click();
      await says('The 20 XLM of pot 0 are yours.');
      const [taken] = await readPots(net, broken.token);
      assert.deepEqual(
        [taken!.state, taken!.broken!.finder, taken!.broken!.how],
        ['broken', broken.coSigner.publicKey(), 'issuer'],
      );
      assert.equal(wallet.signed, 6);
    }));
});
