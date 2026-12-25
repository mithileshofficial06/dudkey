/**
 * A visit that has happened already. When the test network or its tap for free money does not
 * answer, the page walks through the run in evidence/ instead. Every link leads to a
 * transaction of that day, and the page says on every slip that it is not now.
 */

import runFile from '../../evidence/testnet-run.json?url';
import { toUnits } from '../../src/amount.ts';
import { TESTNET, sleep } from '../../src/network.ts';
import { ON_SALE, SUPPLY } from '../../src/rooms.ts';
import type {
  Bought,
  CheckIn,
  Entry,
  Item,
  Outcome,
  RoomNumber,
  SealStep,
  Settled,
  Visit,
} from './visit.ts';

type Name = 'BYBOOK' | 'SEALED';
interface Step {
  what: string;
  hash: string;
}
interface Run {
  ranAt: string;
  tokens: string[];
  steps: Step[];
  attacks: {
    id: string;
    answers: Partial<Record<Name, { ok: boolean; said: string; hash?: string }>>;
  }[];
  warranty: { trades: Step[] };
}

const NAMES: Record<RoomNumber, Name> = { '101': 'BYBOOK', '102': 'SEALED' };

/** What was tried on that day with each thing on the rail. */
const TRIED: Record<Item, string> = {
  master: 'claim-master',
  coSigner: 'claim-co-signer',
  letter: 'signed-before',
  partner: 'claim-allowance',
  coin: 'old-offer',
  locksmith: 'new-key-contract-mint',
};

const link = (hash: string) => `${TESTNET.explorer}/tx/${hash}`;

export class Recorded implements Visit {
  readonly day: string;
  readonly wait = 0;
  readonly #run: Run;
  readonly #note: (entry: Entry) => void;
  readonly #supply: Record<RoomNumber, bigint> = { '101': SUPPLY, '102': SUPPLY };
  #taken = false;

  static async load(note: (entry: Entry) => void): Promise<Recorded> {
    return new Recorded(await (await fetch(runFile)).json(), note);
  }

  private constructor(run: Run, note: (entry: Entry) => void) {
    this.#run = run;
    this.#note = note;
    this.day = new Date(run.ranAt).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }

  async getReady(): Promise<void> {}

  async checkIn(done: (part: CheckIn, link?: string) => void): Promise<void> {
    for (const part of ['purse', 'tokens', 'keys'] as const) {
      await sleep(700);
      done(part);
    }
    await sleep(700);
    done('pot', this.#find('BYBOOK: 100 XLM in the pot'));
    await sleep(700);
    done('lock', this.#find('BYBOOK: signers off, master key off'));
  }

  async buy(): Promise<Bought> {
    await sleep(1200);
    return { link: this.#find('BYBOOK: bought'), left: 30 * 60 };
  }

  async *seal(): AsyncGenerator<SealStep> {
    await sleep(900);
    yield { step: 'find', count: 4 };
    await sleep(1500);
    yield { step: 'swap', link: this.#find('SEALED: old keys off') };
    await sleep(1500);
    yield { step: 'clean', count: 1, link: this.#find('SEALED: an allowance') };
    await sleep(1500);
    yield { step: 'pot', link: this.#find('SEALED: 100 XLM') };
    await sleep(1500);
    yield { step: 'lock', link: this.#find('SEALED: the new key turns itself off') };
    await sleep(900);
    yield { step: 'check' };
  }

  async try(room: RoomNumber, item: Item): Promise<Outcome> {
    await sleep(1100);
    const name = NAMES[room];
    const { answers } = this.#run.attacks.find(({ id }) => id === TRIED[item])!;
    const { ok, said, hash } = answers[name]!;
    const made = !ok ? 0n : item === 'coin' ? toUnits(ON_SALE) : 1n;
    this.#supply[room] += made;
    // On that day the partner was the one who took the pot.
    const potTaken = ok && item === 'partner' && !this.#taken;
    this.#taken ||= potTaken;
    this.#note({ what: `${name}: ${item}`, ok, ...(hash && { link: link(hash) }) });
    return { works: ok, said, ...(hash && { link: link(hash) }), made, potTaken };
  }

  async settle(room: RoomNumber): Promise<Settled> {
    await sleep(1200);
    const held = room === '102';
    return { held, link: this.#find(`${NAMES[room]}: the promise`) };
  }

  async count(room: RoomNumber): Promise<bigint> {
    return this.#supply[room];
  }

  teeth(room: RoomNumber, item: Item): Uint8Array {
    return new TextEncoder().encode(
      this.address(room)
        .slice(8 + item.length)
        .padEnd(40, item),
    );
  }

  address(room: RoomNumber): string {
    const token = this.#run.tokens.find((one) => one.startsWith(NAMES[room]))!;
    return `?${token.replace(':', '-')}&testnet`;
  }

  /** The link to a step of that day. It goes on the list of the visit too. */
  #find(what: string): string {
    const all = [...this.#run.steps, ...this.#run.warranty.trades];
    const step = all.find((one) => one.what.startsWith(what))!;
    this.#note({ what: step.what, ok: true, link: link(step.hash) });
    return link(step.hash);
  }
}
