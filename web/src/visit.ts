/** What can happen during a visit, whether it happens now or was recorded earlier. */

export type RoomNumber = '101' | '102';
export type Item = 'master' | 'coSigner' | 'letter' | 'partner' | 'coin' | 'locksmith';

/** What stands on the receipt after somebody has tried one of these. */
export const TRIED: Record<Item, string> = {
  master: 'master key tried',
  coSigner: 'second signer tried',
  letter: 'old payment sent',
  partner: 'old partner tried',
  coin: 'old offer tried',
  locksmith: 'copy of the last key tried',
};

/** One transaction, for the list at the end. */
export interface Entry {
  what: string;
  ok: boolean;
  /** Where to look it up. */
  link?: string;
}

/** What became of one try at a door. */
export interface Outcome {
  works: boolean;
  /** The network's own words. */
  said: string;
  link?: string;
  /** Units that exist now and did not before. */
  made: bigint;
  potTaken: boolean;
}

export interface Bought {
  link: string;
  /** How many seconds long the warranty is. */
  time: number;
  /** For how many seconds the warranty still runs. */
  left: number;
}

export interface Settled {
  /** Whether the promise held, so that the rest of the price went to the seller. */
  held: boolean;
  link: string;
}

/** The parts of the check-in, in the order in which they are done. */
export const CHECK_IN = ['purse', 'tokens', 'keys', 'pot', 'lock'] as const;
export type CheckIn = (typeof CHECK_IN)[number];

/** The parts of the seal. */
export const SEAL = ['find', 'swap', 'clean', 'pot', 'lock', 'check'] as const;
export interface SealStep {
  step: (typeof SEAL)[number];
  /** How many keys there were at first, or how many things were cleared out. */
  count?: number;
  link?: string;
}

/** Asking again would not help: there is no such token. */
export class NoToken extends Error {}

export interface Visit {
  /** Set if none of this happens now: the day on which it did. */
  readonly day?: string;
  /** Opens the accounts. It can run ahead, before anybody rings the bell. */
  getReady(): Promise<void>;
  /** Makes both tokens, and locks the one in 101 by the book. `done` hears of each part. */
  checkIn(done: (part: CheckIn, link?: string) => void): Promise<void>;
  /** The visitor buys units of the token in 101, with a warranty. */
  buy(): Promise<Bought>;
  /** Changes the lock of 102, step by step. */
  seal(): AsyncGenerator<SealStep>;
  /** Tries something at a door. */
  try(room: RoomNumber, item: Item): Promise<Outcome>;
  /** Ends the warranty on units of that token. Nothing, if nobody bought any. */
  settle(room: RoomNumber): Promise<Settled | undefined>;
  /** Until the warranty on SEALED may be settled, in seconds. */
  readonly wait: number;
  /** Counts the units of a token, once the statistics know of everything. */
  count(room: RoomNumber): Promise<bigint>;
  /** What the teeth of a key are cut from. */
  teeth(room: RoomNumber, item: Item): Uint8Array;
  /** What the page of a token asks for. */
  address(room: RoomNumber): string;
}
