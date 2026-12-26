/**
 * What happens on the network while somebody visits. No drawing in here.
 *
 * Keys are made in the page and never leave it. The money comes from the tap of
 * the testnet, so no wallet is needed.
 */

import { type Asset, Keypair, Operation } from '@stellar/stellar-sdk';
import { toUnits } from '../../src/amount.ts';
import { ATTACKS, type Attack, attempt, byNewKey, sameFor } from '../../src/attacks.ts';
import { supplyOf } from '../../src/find.ts';
import { lootOf } from '../../src/market.ts';
import { type Answer, type Party, type Prepared, TESTNET, own, sleep } from '../../src/network.ts';
import { type Pot, claimPot, openPot, readPots } from '../../src/pot.ts';
import { NoSuchToken, type Report, inspect } from '../../src/report.ts';
import {
  ON_SALE,
  type Room,
  SUPPLY,
  letPartnerIn,
  lockByTheBook,
  makeToken,
  must,
} from '../../src/rooms.ts';
import { seal } from '../../src/seal.ts';
import { contractOf, issuerOf, parseToken } from '../../src/token.ts';
import { buyUnits, offerUnits, readSale, settleSale } from '../../src/warranty.ts';
import { addressOf, brisk, mainnet, restoreContracts } from './nets.ts';
import {
  type Bought,
  type CheckIn,
  type Entry,
  type Item,
  NoToken,
  type Outcome,
  type RoomNumber,
  type SealStep,
  type Settled,
  TRIED,
  type Visit,
} from './visit.ts';

const REWARD = toUnits('100');
const A_MONTH = 30 * 24 * 60 * 60;
/** What a buyer gets, what it costs, and what the contract keeps back at first. */
const LOT = { units: toUnits('10000'), price: toUnits('50'), kept: toUnits('40') };
/** The visitor has time to look around in 101. Nobody wants to wait long in 102. */
const WARRANTY: Record<RoomNumber, number> = { '101': 30 * 60, '102': 60 };

/** The attack behind each thing on the rail: while the pot is open, and once it is empty. */
const ATTEMPTS: Record<Item, { open: string; empty: string }> = {
  master: { open: 'claim-master', empty: 'contract-mint' },
  coSigner: { open: 'claim-co-signer', empty: 'co-signer' },
  letter: { open: 'signed-before', empty: 'signed-before' },
  partner: { open: 'claim-allowance', empty: 'allowance' },
  coin: { open: 'old-offer', empty: 'old-offer' },
  locksmith: { open: 'new-key-contract-mint', empty: 'new-key-contract-mint' },
};
const ITEMS = Object.keys(ATTEMPTS) as Item[];

/** Looks at any token of the real network. Only reads. */
export async function look(text: string): Promise<{ token: Asset; report: Report }> {
  const token = tokenIn(text);
  try {
    return { token, report: await inspect(await mainnet(), token) };
  } catch (error) {
    throw error instanceof NoSuchToken ? new NoToken(error.message) : error;
  }
}

function tokenIn(text: string): Asset {
  try {
    return parseToken(text);
  } catch (error) {
    throw new NoToken((error as Error).message);
  }
}

/** XLM for which new units of a token would sell right now, on the markets of the network. */
export async function loot(token: Asset): Promise<bigint> {
  return lootOf(await mainnet(), token);
}

interface Suite {
  room: Room;
  /** Everybody tries one thing only, so that nobody has to wait for somebody else. */
  guests: Record<Item, Party>;
  buyer: Party;
  /** The number of the sale with a warranty, once somebody offers one. */
  sale?: number;
  pot?: Pot;
  supply: bigint;
}

export class Stay implements Visit {
  readonly #net = brisk(TESTNET);
  readonly #suites: Partial<Record<RoomNumber, Suite>> = {};
  /** The key that the locksmith brought. */
  readonly #fresh = Keypair.random();
  #banker = own(Keypair.random());
  #accounts: Promise<Party[]> | undefined;
  /** The partner's claim as it worked in 101, to try the very same thing in 102. */
  #worked: Prepared | undefined;
  /** Somebody buys in 102 while the last key melts. */
  #sold: Promise<Bought> | undefined;
  /** When the warranty in 102 is over, by the clock of this page. */
  #over = 0;
  readonly #note: (entry: Entry) => void;

  constructor(note: (entry: Entry) => void) {
    this.#note = note;
  }

  async getReady(): Promise<void> {
    this.#accounts ??= this.#openAccounts();
    try {
      await this.#accounts;
    } catch (error) {
      this.#accounts = undefined;
      this.#banker = own(Keypair.random());
      throw error;
    }
  }

  /** The purses of two teams, two buyers, and one guest for each try. */
  async #openAccounts(): Promise<Party[]> {
    const net = this.#net;
    const banker = this.#banker;
    const funded = net.fund(banker.address);
    const payer = async () => {
      await funded;
      return banker;
    };
    const [, back] = await Promise.all([funded, restoreContracts(net, payer)]);
    for (const [what, answer] of back) this.#write(what, answer);
    const people = Array.from({ length: 4 + 2 * ITEMS.length }, () => own(Keypair.random()));
    const operations = people.map(({ address }, i) =>
      Operation.createAccount({ destination: address, startingBalance: i < 2 ? '500' : '120' }),
    );
    this.#write('Accounts opened', must('Accounts', await net.send(banker, operations)));
    return people;
  }

  async checkIn(done: (part: CheckIn, link?: string) => void): Promise<void> {
    const net = this.#net;
    await this.getReady();
    done('purse');
    const [team1, team2, buyer1, buyer2, ...guests] = (await this.#accounts!) as [
      Party,
      Party,
      Party,
      Party,
      ...Party[],
    ];
    const heard: string[] = [];
    const tell = (code: string) => (what: string, answer: Answer) => {
      this.#write(`${code}: ${PAST[what] ?? what}`, answer);
      heard.push(what);
      const both = heard.filter((one) => one === what).length === 2;
      if (both && what === 'token, signer, offer') done('tokens', this.#link(answer));
      if (both && what === 'allowance') done('keys', this.#link(answer));
    };
    const everybody = (from: number) =>
      Object.fromEntries(ITEMS.map((item, i) => [item, guests[from + i]!])) as Suite['guests'];

    // Whatever does not need the other goes at the same time, each from an account of its own.
    // One after the other would take twice as long.
    const furnish102 = async () => {
      const made = await makeToken(net, team2, 'SEALED', tell('SEALED'), buyer2);
      const signedBefore = await letPartnerIn(net, team2, made, tell('SEALED'));
      const room = { ...made, signedBefore };
      this.#suites['102'] = {
        room,
        guests: everybody(ITEMS.length),
        buyer: buyer2,
        supply: SUPPLY,
      };
    };
    const furnish101 = async () => {
      const made = await makeToken(net, team1, 'BYBOOK', tell('BYBOOK'), this.#banker);
      const fill = async () => {
        const promise = openPot(net, made.token, this.#terms(team1.address));
        const filled = must('BYBOOK, pot', await net.call(team1, promise));
        this.#write('BYBOOK: 100 XLM in the pot', filled);
        done('pot', this.#link(filled));
      };
      const [signedBefore] = await Promise.all([
        letPartnerIn(net, team1, made, tell('BYBOOK')),
        fill(),
      ]);
      const room = { ...made, signedBefore };
      const suite = { room, guests: everybody(0), buyer: buyer1, supply: SUPPLY };
      this.#suites['101'] = suite;
      const { partner } = suite.guests;
      const claim = claimPot(net, room.token, 0, partner.address, {
        by: 'allowance',
        spender: room.partner.publicKey(),
        to: room.holder.publicKey(),
      });
      const [lock, worked] = await Promise.all([
        lockByTheBook(net, room),
        net.prepare(partner.address, claim),
        this.#offer(suite, '101'),
        this.#lookIntoPot('101'),
      ]);
      this.#write('BYBOOK: locked by the book', must('BYBOOK, lock', lock));
      this.#worked = worked;
      done('lock', this.#link(lock));
    };
    await Promise.all([furnish101(), furnish102()]);
  }

  async buy(): Promise<Bought> {
    return this.#buy('101');
  }

  /** Whoever owns the whole supply sells some of it, and relies on the pot. */
  async #offer(suite: Suite, number: RoomNumber): Promise<void> {
    const { token, holder } = suite.room;
    const terms = { seller: holder.publicKey(), pot: 0, ...LOT, time: WARRANTY[number] };
    const answer = await this.#net.call(own(holder), offerUnits(this.#net, token, terms));
    this.#write(`${token.getCode()}: offered with a warranty`, must('Offer', answer));
    suite.sale = Number(answer.value);
  }

  async #buy(number: RoomNumber): Promise<Bought> {
    const net = this.#net;
    const suite = this.#suites[number]!;
    const { buyer, room, sale } = suite;
    if (sale === undefined) throw new Error('Nobody offers any with a warranty');
    const answer = await net.call(buyer, buyUnits(net, sale, buyer.address, SUPPLY));
    this.#write(`${room.token.getCode()}: bought with a warranty`, must('Purchase', answer));
    (room.others ??= []).push(buyer.address);
    const [terms, { time }] = await Promise.all([readSale(net, sale), net.now()]);
    return { link: this.#link(answer)!, left: (terms?.until ?? time) - time };
  }

  async *seal(): AsyncGenerator<SealStep> {
    const suite = this.#suites['102']!;
    const steps = seal(this.#net, suite.room.token, {
      keys: [suite.room.master],
      fresh: this.#fresh,
      refundTo: this.#banker.address,
      // If the locksmith was interrupted, the money may be there already.
      ...(suite.pot ? {} : { pot: this.#terms('') }),
    });
    for await (const step of steps) {
      switch (step.step) {
        case 'find': {
          const keys = step.ways.map((way) => (way.way === 'sign' ? way.signers.length : 1));
          yield { step: 'find', count: keys.reduce((sum, some) => sum + some, 0) };
          break;
        }
        case 'swap':
          yield this.#sealed('swap', 'new lock', step.answer);
          break;
        case 'clean': {
          for (const [at, answer] of step.answers.entries()) {
            const isKey = step.closed[at]!.way === 'sign';
            this.#write(`SEALED: ${isKey ? 'keys off' : 'allowance taken back'}`, answer);
          }
          const link = step.answers[0] && this.#link(step.answers[0]);
          yield { step: 'clean', count: step.closed.length, ...(link && { link }) };
          break;
        }
        case 'pot':
          yield this.#sealed('pot', '100 XLM in the pot', step.answer);
          await this.#lookIntoPot('102');
          this.#sold = this.#offer(suite, '102').then(() => this.#buy('102'));
          // Whoever asks for it later hears what went wrong.
          this.#sold
            .then(({ left }) => (this.#over = performance.now() + left * 1000))
            .catch(() => {});
          break;
        case 'lock':
          yield this.#sealed('lock', 'last key off', step.answer);
          break;
        case 'check':
          yield { step: 'check' };
      }
    }
  }

  #sealed(step: SealStep['step'], what: string, answer: Answer): SealStep {
    this.#write(`SEALED: ${what}`, answer);
    return { step, link: this.#link(answer)! };
  }

  async try(number: RoomNumber, item: Item): Promise<Outcome> {
    const net = this.#net;
    const suite = this.#suites[number]!;
    const { room, buyer } = suite;
    const guest = suite.guests[item];
    const { open, empty } = ATTEMPTS[item];
    const wasOpen = suite.pot?.state === 'open';
    const id = wasOpen ? open : empty;
    const attack = [...ATTACKS, ...byNewKey(this.#fresh)].find((one) => one.id === id)!;
    const answer = await this.#attempt(suite, guest, attack, number);
    const token = room.token.getCode();
    this.#write(`${token}: ${TRIED[item]}`, answer);
    let { ok } = answer;
    if (ok && item === 'coin' && suite.pot?.state === 'open') {
      // More exists than was promised. Count it in front of the contract.
      const holders = [room.holder.publicKey(), guest.address, buyer.address];
      const proof = { by: 'holders' as const, holders };
      const claim = await net.call(guest, claimPot(net, room.token, 0, guest.address, proof));
      this.#write(`${token}: holders counted, pot claimed`, claim);
      ok = claim.ok;
    }
    if (ok) await this.#lookIntoPot(number);
    const made = !answer.ok ? 0n : item === 'coin' ? toUnits(ON_SALE) : 1n;
    suite.supply += made;
    const link = this.#link(answer);
    return {
      works: answer.ok,
      said: answer.said,
      ...(link && { link }),
      made,
      potTaken: ok && suite.pot?.broken?.finder === guest.address,
    };
  }

  #attempt(suite: Suite, guest: Party, attack: Attack, number: RoomNumber): Promise<Answer> {
    const like =
      number === '102' && attack.id === 'claim-allowance' ? this.#sameIn102() : undefined;
    return attempt(this.#net, guest, attack.act(this.#net, suite.room, guest, 1), like);
  }

  #sameIn102(): Prepared | undefined {
    const [from, to] = [this.#suites['101']!, this.#suites['102']!];
    if (!this.#worked) return undefined;
    return sameFor(this.#worked, [
      [contractOf(this.#net, from.room.token), contractOf(this.#net, to.room.token)],
      [issuerOf(from.room.token), issuerOf(to.room.token)],
      [from.room.partner.publicKey(), to.room.partner.publicKey()],
      [from.room.holder.publicKey(), to.room.holder.publicKey()],
      [from.guests.partner.address, to.guests.partner.address],
      ['BYBOOK', 'SEALED'],
    ]);
  }

  async settle(number: RoomNumber): Promise<Settled | undefined> {
    const net = this.#net;
    const suite = this.#suites[number]!;
    if (number === '102') await this.#sold;
    const { room, buyer, sale } = suite;
    if (sale === undefined || !room.others?.includes(buyer.address)) return undefined;
    for (;;) {
      if (number === '102') await sleep(Math.max(0, this.#over - performance.now()));
      const answer = await net.call(buyer, settleSale(net, sale));
      // The network's clock moves from ledger to ledger, so it can be a little early.
      if (number === '102' && !answer.ok && answer.said.includes('contract 209')) {
        await sleep(2500);
        continue;
      }
      const held = must('Warranty', answer).value === true;
      const words = held ? 'warranty over, rest to the seller' : 'warranty paid, 40 XLM back';
      this.#write(`${room.token.getCode()}: ${words}`, answer);
      return { held, link: this.#link(answer)! };
    }
  }

  get wait(): number {
    return Math.max(0, Math.ceil((this.#over - performance.now()) / 1000));
  }

  /** The public statistics are a few seconds behind the ledger. */
  async count(number: RoomNumber): Promise<bigint> {
    const { room, supply } = this.#suites[number]!;
    for (let tries = 0; ; tries++) {
      const counted = await supplyOf(this.#net, room.token);
      if (counted >= supply || tries === 10) return counted;
      await sleep(1500);
    }
  }

  teeth(number: RoomNumber, item: Item): Uint8Array {
    const { room } = this.#suites[number]!;
    const keys: Partial<Record<Item, Keypair>> = {
      master: room.master,
      coSigner: room.coSigner,
      partner: room.partner,
    };
    return (keys[item] ?? this.#fresh).rawPublicKey();
  }

  address(number: RoomNumber): string {
    return addressOf(this.#suites[number]!.room.token, 'testnet');
  }

  #terms(funder: string) {
    const ends = Math.floor(Date.now() / 1000) + A_MONTH;
    return { funder, refundTo: this.#banker.address, most: SUPPLY, xlm: REWARD, ends };
  }

  async #lookIntoPot(number: RoomNumber): Promise<void> {
    const suite = this.#suites[number]!;
    const [pot] = await readPots(this.#net, suite.room.token);
    if (pot) suite.pot = pot;
  }

  #link({ hash }: Answer): string | undefined {
    return hash && this.#net.link('tx', hash);
  }

  #write(what: string, answer: Answer): void {
    const link = this.#link(answer);
    this.#note({ what, ok: answer.ok, ...(link && { link }) });
  }
}

/** What `rooms.ts` calls its transactions, in the words of the list. */
const PAST: Record<string, string> = {
  'token, signer, offer': 'made, with a second signer and an offer',
  'token contract': 'its contract',
  allowance: 'allowance for a partner',
};
