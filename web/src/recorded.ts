/**
 * A visit that has happened already. When the test network or its tap for free money does not
 * answer, the page walks through the run in evidence/ instead. Every link leads to a
 * transaction of that day, and the page says on every slip that it is not now.
 */

import receiptsFile from '../../evidence/receipts.json?url';
import runFile from '../../evidence/testnet-run.json?url';
import { sleep } from '../../src/network.ts';
import { type Receipt, newUnits } from '../../src/receipt.ts';
import { SUPPLY } from '../../src/rooms.ts';
import { receiptAt } from './places.ts';
import {
  type Bought,
  type CheckIn,
  type Entry,
  type Item,
  type Outcome,
  type RoomNumber,
  type SealStep,
  type Settled,
  TRIED,
  type Visit,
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
  /** How many keys there were to SEALED, and how many allowances had to go. */
  seal: { found: number; cleaned: number };
  attacks: {
    id: string;
    answers: Partial<Record<Name, { ok: boolean; said: string; hash?: string }>>;
  }[];
  warranty: { trades: Step[] };
}

const NAMES: Record<RoomNumber, Name> = { '101': 'BYBOOK', '102': 'SEALED' };

/** What was tried on that day with each thing on the rail. */
const ATTACKS: Record<Item, string> = {
  master: 'claim-master',
  coSigner: 'claim-co-signer',
  letter: 'signed-before',
  partner: 'claim-allowance',
  coin: 'old-offer',
  locksmith: 'new-key-contract-mint',
};

async function file<T>(url: string): Promise<T> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`The recorded run is not there: ${answer.status}`);
  return answer.json();
}

export class Recorded implements Visit {
  readonly day: string;
  readonly wait = 0;
  readonly #run: Run;
  /** What the network has booked for each transaction of that day. */
  readonly #receipts: Map<string, Receipt>;
  readonly #note: (entry: Entry) => void;
  readonly #supply: Record<RoomNumber, bigint> = { '101': SUPPLY, '102': SUPPLY };
  #taken = false;
  /** Whether more than a million BYBOOK exist by now. */
  #broken = false;
  #bought = false;

  static async load(note: (entry: Entry) => void): Promise<Recorded> {
    const [run, { receipts }] = await Promise.all([
      file<Run>(runFile),
      file<{ receipts: Receipt[] }>(receiptsFile),
    ]);
    return new Recorded(run, receipts, note);
  }

  private constructor(run: Run, receipts: Receipt[], note: (entry: Entry) => void) {
    this.#run = run;
    this.#receipts = new Map(receipts.map((receipt) => [receipt.transaction, receipt]));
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
    done('pot', this.#find('BYBOOK: 100 XLM in the pot').link);
    await sleep(700);
    done('lock', this.#find('BYBOOK: signers off, master key off').link);
  }

  async buy(): Promise<Bought> {
    await sleep(1200);
    // The contract on the ledger does the same.
    if (this.#broken) throw new Error('The promise is broken, so the contract sells none');
    this.#bought = true;
    const { link, receipt } = this.#find('BYBOOK: bought');
    // It began with the purchase.
    const time = receipt.until! - Date.parse(receipt.time) / 1000;
    return { link, time, left: time };
  }

  async *seal(): AsyncGenerator<SealStep> {
    const { found, cleaned } = this.#run.seal;
    await sleep(900);
    yield { step: 'find', count: found };
    await sleep(1500);
    yield { step: 'swap', link: this.#find('SEALED: old keys off').link };
    await sleep(1500);
    yield { step: 'clean', count: cleaned, link: this.#find('SEALED: an allowance').link };
    await sleep(1500);
    yield { step: 'pot', link: this.#find('SEALED: 100 XLM').link };
    await sleep(1500);
    yield { step: 'lock', link: this.#find('SEALED: the new key turns itself off').link };
    await sleep(900);
    yield { step: 'check' };
  }

  async try(room: RoomNumber, item: Item): Promise<Outcome> {
    await sleep(1100);
    const name = NAMES[room];
    const { answers } = this.#run.attacks.find(({ id }) => id === ATTACKS[item])!;
    const { ok, said, hash } = answers[name]!;
    const receipt = this.#receipts.get(hash ?? '');
    const made = ok && receipt ? newUnits(receipt) : 0n;
    this.#supply[room] += made;
    this.#broken ||= ok && room === '101';
    // On that day one of them was the first at the pot, and only that one was paid.
    const potTaken = ok && receipt?.proof !== undefined && !this.#taken;
    this.#taken ||= potTaken;
    const link = hash && receiptAt(hash);
    this.#note({ what: `${name}: ${TRIED[item]}`, ok, ...(link && { link }) });
    return { works: ok, said, ...(link && { link }), made, potTaken };
  }

  async settle(room: RoomNumber): Promise<Settled | undefined> {
    await sleep(1200);
    // In 102 somebody else buys some.
    if (room === '101' && !this.#bought) return undefined;
    const { link, receipt } = this.#find(`${NAMES[room]}: the promise`);
    return { held: receipt.held === true, link };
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

  /** A step of that day. It goes on the list of the visit too. */
  #find(what: string): { link: string; receipt: Receipt } {
    const all = [...this.#run.steps, ...this.#run.warranty.trades];
    const step = all.find((one) => one.what.startsWith(what))!;
    const link = receiptAt(step.hash);
    this.#note({ what: step.what, ok: true, link });
    return { link, receipt: this.#receipts.get(step.hash)! };
  }
}
