/**
 * The types of https://mithileshofficial06.github.io/dudkey/dudkey.js
 *
 * Put this file next to your code, and tell TypeScript in your tsconfig.json that it belongs there:
 *
 *   "paths": { "https://mithileshofficial06.github.io/dudkey/dudkey.js": ["./dudkey.d.ts"] }
 *
 * Amounts are bigints and count the smallest unit, 0.0000001. Times are in seconds, as in Unix.
 */

/** Reads the ledger. Takes a token of mainnet or testnet, as CODE:ISSUER or CODE-ISSUER. */
export function check(token: string, options?: Options): Promise<Report>;

/**
 * Yes or no, for whoever lists a token or lends against it, and why. If nobody could look, the
 * promise is rejected with an error. That is no answer, and neither a yes nor a no.
 */
export function decide(
  token: string,
  demand?: Options & Demand,
): Promise<Decision & { report: Report }>;

/** The badge of a token as an SVG. */
export function badge(report: Report): string;

/** '1000' becomes 10000000000n. */
export function toUnits(amount: string): bigint;

/** 10000000000n becomes '1,000'. */
export function pretty(units: bigint): string;

/** An answer as JSON, with amounts as decimal text and each way in words. */
export function toJson(answer: object): string;

export interface Options {
  /** Where to look. If you leave it out, we look up which network knows the token. */
  network?: 'mainnet' | 'testnet';
  /** Addresses that may have an allowance older than the network remembers. */
  spenders?: string[];
}

export interface Demand {
  /** For so many days from now the money has to stay. 30 if you do not say. */
  days?: number;
  /** So much XLM has to be in pots. If you leave it out: more than new ones would sell for. */
  xlm?: bigint;
  /**
   * The most tokens that there may ever be. A pot may promise so many, and a locked issuer may still
   * sell the rest of them. It is a no if there are more already. If you leave it out, no more may
   * come than there are.
   */
  most?: bigint;
  /** Whether another token with more holders may have the same name. */
  sameName?: boolean;
}

export type Verdict =
  /** We found no way to make more, and money of the issuer says the same. */
  | 'sealed'
  /** We found no way, and money of somebody else says the same. */
  | 'backed'
  /** We found no way. No money that counts today says the same. */
  | 'locked'
  /** We found no way, but could not look everywhere. */
  | 'unsure'
  /** The issuer is locked, and more can be made all the same. */
  | 'leaking'
  /** The issuer can make more. */
  | 'open'
  /** Somebody has taken a pot of the issuer with a proof. */
  | 'broken';

/** A way to make more. */
export type Way =
  /** Enough keys still count for the issuer. */
  | { way: 'sign'; signers: Signer[]; need: number }
  /** The issuer was deleted. Whoever pays for the account again can use its old key. */
  | { way: 'reopen' }
  /** The contract of the token obeys somebody else. */
  | { way: 'admin'; who: string }
  /** An open offer of the issuer makes more for whoever accepts it. */
  | { way: 'offer'; id: string; amount: bigint; wants: string; price: string }
  /** `spender` may still take some from the issuer, until the ledger `until`. */
  | { way: 'allowance'; spender: string; amount: bigint; until: number };

export interface Signer {
  key: string;
  weight: number;
  kind: 'key' | 'transaction signed in advance' | 'secret word';
}

export interface Report {
  /** Goes up when something in here changes its meaning. */
  version: 1;
  /** CODE:ISSUER */
  token: string;
  network: 'mainnet' | 'testnet';
  verdict: Verdict;
  /** Every way to make more that we found. */
  ways: Way[];
  /** Whether we could look everywhere. If not, an old allowance may be missing. */
  complete: boolean;
  /** The clock of the network when we asked. */
  time: number;
  /** The ledger that the issuer was read from. */
  ledger: number;
  /** The first ledger from which we know all allowances. */
  allowancesSince: number;
  /** How many there are. */
  supply: bigint;
  /**
   * How many there can be at most: `supply`, and all that is still open. Nothing, if somebody can
   * make as many as they like, or if `complete` is false.
   */
  limit?: bigint | undefined;
  /** How many accounts are set up to hold it. */
  trustlines: number;
  /** The money that says today that nobody can make more. */
  backing: Backing;
  /** All pots of the token, oldest first. */
  pots: Pot[];
  /** How many pots of the issuer somebody has taken with a proof. This never goes down. */
  breaches: number;
  /** Whether there can be a pot at all. Mainnet has no contract for it yet. */
  potContract: 'here' | 'not here' | 'wiped';
  /** Whether the contract of the token is on the ledger. */
  hasContract: boolean;
  /** Whether the network remembers everything since the issuer was made. */
  young: boolean;
  /** Whether the issuer has to approve each holder. */
  approves: boolean;
  /** When the whole ledger was counted last. `namesake` and `promised` are from there. */
  counted?: string;
  /** Another token with the same name and more holders. */
  namesake?: { token: string; holders: number } | undefined;
  /** What the website of its team promises. */
  promised?: Promised | undefined;
}

export interface Backing {
  /** From the issuer of the token. */
  issuer: bigint;
  /** From anybody else. */
  others: bigint;
  /** When the first of it may leave. */
  until?: number;
}

export interface Pot {
  issuer: string;
  /** Who has paid. */
  funder: string;
  /** Where the money goes if nobody wins it. */
  refundTo: string;
  /** The promise: there will never be more than this. */
  most: bigint;
  xlm: bigint;
  /** Until then the money has to stay. */
  ends: number;
  state: 'open' | 'broken' | 'refunded';
  /** Who has shown the promise false, with which proof, and when. */
  broken?: { finder: string; how: 'issuer' | 'allowance' | 'admin' | 'holders'; at: number };
}

export interface Promised {
  site: string;
  kind: 'fixed' | 'max' | 'sentence';
  most: bigint;
  readAt: string;
  /** Whether the website answered in the last count. */
  confirmed: boolean;
}

export interface Decision {
  yes: boolean;
  /** Each rule, whether the token meets it, and why. */
  rules: { rule: RuleName; ok: boolean; why: string }[];
  asked: { days: number; most: bigint; xlm?: bigint; sameName: boolean };
  /** In XLM: what is still in pots, what of it counts today, and what meets your demand. */
  money: { deposited: bigint; standing: bigint; eligible: bigint; loot?: bigint };
  /** Each pot under its number in `report.pots`, and what speaks against it. */
  pots: { number: number; xlm: bigint; flaw?: Flaw; why?: string }[];
  /** Goes up when one of the rules changes. */
  version: 4;
}

export type RuleName =
  /** Nobody can make more, or no more than `most`. */
  | 'final'
  /** We could look everywhere. */
  | 'complete'
  /** There are more than the website of the team has promised. It is here only if that is so. */
  | 'promise'
  /** The money that you ask for is there, and stays long enough. */
  | 'money'
  /** It is more than new ones would sell for. */
  | 'enough'
  /** This may be a copy of a larger token. It is here only if that is so. */
  | 'name';

export type Flaw =
  /** It allows for far more than there are. */
  | 'above'
  /** It can leave too early. */
  | 'short'
  /** It allows for fewer than there are already. */
  | 'below'
  /** Its time is over. */
  | 'over'
  /** Somebody has won it. */
  | 'taken'
  /** It went back. */
  | 'back';
