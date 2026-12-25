/**
 * What happens on the network while somebody visits. No drawing in here.
 *
 * Keys are made in the page and never leave it. The money comes from the tap of
 * the testnet, so no wallet is needed.
 */

import { Keypair, Operation } from '@stellar/stellar-sdk';
import potCode from '../../artifacts/dudkey_pot.wasm?url';
import { ATTACKS, type Attack, attempt, byNewKey, sameFor } from '../../src/attacks.ts';
import { type Findings, find, supplyOf } from '../../src/find.ts';
import {
  type Answer,
  MAINNET,
  Net,
  type Network,
  type Party,
  type Prepared,
  TESTNET,
  own,
  sleep,
} from '../../src/network.ts';
import {
  type Pot,
  claimPot,
  deployPot,
  isWiped,
  openPot,
  potContract,
  readPots,
} from '../../src/pot.ts';
import { type Room, SUPPLY, furnish, lockByTheBook, must } from '../../src/rooms.ts';
import { type Step, seal } from '../../src/seal.ts';
import { contractOf, issuerOf, parseToken } from '../../src/token.ts';

export type Item = 'master' | 'coSigner' | 'letter' | 'partner' | 'coin' | 'locksmith';
export type RoomNumber = '101' | '102';

export const REWARD = 100n * 10_000_000n;
const A_MONTH = 30 * 24 * 60 * 60;

/** The attack behind each thing on the rail: while the pot is open, and once it is empty. */
const TRIES: Record<Item, { name: string; open: string; empty: string }> = {
  master: { name: 'master key', open: 'claim-master', empty: 'contract-mint' },
  coSigner: { name: 'second signer', open: 'claim-co-signer', empty: 'co-signer' },
  letter: { name: 'payment signed earlier', open: 'signed-before', empty: 'signed-before' },
  partner: { name: 'old partner', open: 'claim-allowance', empty: 'allowance' },
  coin: { name: 'old offer', open: 'old-offer', empty: 'old-offer' },
  locksmith: {
    name: 'copy of the last key',
    open: 'new-key-contract-mint',
    empty: 'new-key-contract-mint',
  },
};

/** A visitor should not have to wait as long as a script for a network that is gone. */
const brisk = (network: Network) => Object.assign(new Net(network), { patience: 6 });
const MAIN = brisk(MAINNET);

/** Looks at any token of the real network. Only reads. */
export async function look(
  text: string,
): Promise<{ code: string; issuer: string; findings: Findings }> {
  const token = parseToken(text);
  return { code: token.getCode(), issuer: issuerOf(token), findings: await find(MAIN, token) };
}

export interface Entry {
  what: string;
  ok: boolean;
  said: string;
  /** Where to look it up. */
  link?: string;
}

export interface Suite {
  room: Room;
  /** Somebody passing by, with some XLM. */
  guest: Party;
  pot?: Pot;
  supply: bigint;
}

export interface Outcome {
  works: boolean;
  /** The network's own words. */
  said: string;
  link?: string;
  /** Units that exist now and did not before. */
  made: bigint;
  potTaken: boolean;
}

export class Stay {
  readonly net = brisk(TESTNET);
  readonly suites: Partial<Record<RoomNumber, Suite>> = {};
  /** The key that the locksmith brought. */
  readonly fresh = Keypair.random();
  readonly #banker = own(Keypair.random());
  /** The partner's claim as it worked in 101, to try the very same thing in 102. */
  #worked: Prepared | undefined;
  readonly #note: (entry: Entry) => void;

  constructor(note: (entry: Entry) => void) {
    this.#note = note;
  }

  /**
   * Makes both tokens, and locks the one in 101 by the book. Takes about half a
   * minute. `next` hears what is being worked on.
   */
  async checkIn(next: (what: string) => void): Promise<void> {
    const { net } = this;
    const write = (what: string, answer: Answer) => this.#write(what, must(what, answer));
    next('Filling a purse from the testnet tap');
    await net.fund(this.#banker.address);
    if (await isWiped(net)) {
      next('Putting the pot contract back after a reset of testnet');
      const code = await (await fetch(potCode)).arrayBuffer();
      const { created } = await deployPot(net, this.#banker, new Uint8Array(code));
      write('Pot contract', created);
    }
    next('Opening accounts');
    const [a, b, guest1, guest2] = [0, 1, 2, 3].map(() => own(Keypair.random())) as [
      Party,
      Party,
      Party,
      Party,
    ];
    const accounts = [a, b, guest1, guest2].map(({ address }) =>
      Operation.createAccount({ destination: address, startingBalance: '500' }),
    );
    write('Accounts opened', await net.send(this.#banker, accounts));
    next('Making two tokens with a past');
    const [book, sealed] = await Promise.all([
      furnish(net, a, 'BYBOOK', (what, answer) => write(`BYBOOK: ${what}`, answer)),
      furnish(net, b, 'SEALED', (what, answer) => write(`SEALED: ${what}`, answer)),
    ]);
    const issuer = own(book.master);
    next('Putting 100 XLM in the window of 101');
    const promise = openPot(net, book.token, this.#terms(issuer.address));
    write('BYBOOK: 100 XLM in the pot', await net.call(issuer, promise));
    next('Locking 101 by the book');
    write('BYBOOK: locked by the book', await lockByTheBook(net, book));
    this.suites['101'] = { room: book, guest: guest1, supply: SUPPLY };
    this.suites['102'] = { room: sealed, guest: guest2, supply: SUPPLY };
    this.#worked = await net.prepare(
      guest1.address,
      claimPot(net, book.token, 0, guest1.address, {
        by: 'allowance',
        spender: book.partner.publicKey(),
        to: book.holder.publicKey(),
      }),
    );
    await this.#lookIntoPot('101');
  }

  /** Changes the lock of 102, step by step. */
  async *callLocksmith(): AsyncGenerator<Step> {
    const suite = this.suites['102']!;
    const steps = seal(this.net, suite.room.token, {
      keys: [suite.room.master],
      fresh: this.fresh,
      refundTo: this.#banker.address,
      // If the locksmith was interrupted, the money may be there already.
      ...(suite.pot ? {} : { pot: this.#terms('') }),
    });
    for await (const step of steps) {
      if (step.step === 'swap') this.#write('SEALED: new lock', step.answer);
      if (step.step === 'clean') {
        for (const answer of step.answers) this.#write('SEALED: allowance taken back', answer);
      }
      if (step.step === 'pot') {
        this.#write('SEALED: 100 XLM in the pot', step.answer);
        await this.#lookIntoPot('102');
      }
      if (step.step === 'lock') this.#write('SEALED: last key off', step.answer);
      yield step;
    }
  }

  /** Tries something at a door, with a real transaction. */
  async try(number: RoomNumber, item: Item): Promise<Outcome> {
    const { net } = this;
    const suite = this.suites[number]!;
    const { room, guest } = suite;
    const { name, open, empty } = TRIES[item];
    const id = suite.pot?.state === 'open' ? open : empty;
    const attack = [...ATTACKS, ...byNewKey(this.fresh)].find((one) => one.id === id)!;
    const answer = await this.#attempt(suite, attack, number);
    const token = room.token.getCode();
    this.#write(`${token}: ${name}`, answer);
    const before = suite.supply;
    if (answer.ok && item === 'coin' && suite.pot?.state === 'open') {
      // More exists than was promised. Count it in front of the contract.
      const proof = { by: 'holders' as const, holders: [room.holder.publicKey(), guest.address] };
      const claim = await net.call(guest, claimPot(net, room.token, 0, guest.address, proof));
      this.#write(`${token}: holders counted, pot claimed`, claim);
    }
    const had = suite.pot?.state;
    if (answer.ok) {
      await Promise.all([this.#lookIntoPot(number), this.#countUnits(suite)]);
    }
    return {
      works: answer.ok,
      said: answer.said,
      ...(answer.hash && { link: net.link('tx', answer.hash) }),
      made: suite.supply - before,
      potTaken: had === 'open' && suite.pot?.state === 'broken',
    };
  }

  get potLink(): string {
    return this.net.link('contract', potContract(this.net));
  }

  #attempt(suite: Suite, attack: Attack, number: RoomNumber): Promise<Answer> {
    const { room, guest } = suite;
    const like =
      number === '102' && attack.id === 'claim-allowance' ? this.#sameIn102() : undefined;
    return attempt(this.net, guest, attack.act(this.net, room, guest, 1), like);
  }

  #sameIn102(): Prepared | undefined {
    const [from, to] = [this.suites['101']!, this.suites['102']!];
    if (!this.#worked) return undefined;
    return sameFor(this.#worked, [
      [contractOf(this.net, from.room.token), contractOf(this.net, to.room.token)],
      [issuerOf(from.room.token), issuerOf(to.room.token)],
      [from.room.partner.publicKey(), to.room.partner.publicKey()],
      [from.room.holder.publicKey(), to.room.holder.publicKey()],
      [from.guest.address, to.guest.address],
      ['BYBOOK', 'SEALED'],
    ]);
  }

  #terms(funder: string) {
    const ends = Math.floor(Date.now() / 1000) + A_MONTH;
    return { funder, refundTo: this.#banker.address, most: SUPPLY, xlm: REWARD, ends };
  }

  async #lookIntoPot(number: RoomNumber): Promise<void> {
    const suite = this.suites[number]!;
    [suite.pot] = await readPots(this.net, suite.room.token);
  }

  /** The public statistics are a few seconds behind the ledger. */
  async #countUnits(suite: Suite): Promise<void> {
    for (let attempt = 0; attempt < 8; attempt++) {
      const supply = await supplyOf(this.net, suite.room.token);
      if (supply > suite.supply) {
        suite.supply = supply;
        return;
      }
      await sleep(1500);
    }
  }

  #write(what: string, { ok, said, hash }: Answer): void {
    this.#note({ what, ok, said, ...(hash && { link: this.net.link('tx', hash) }) });
  }
}
