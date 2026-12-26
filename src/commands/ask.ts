/** Answers and keys, from the options, from a script, or from whoever sits in front of the screen. */

import { stdin } from 'node:process';
import { Keypair, StrKey } from '@stellar/stellar-sdk';
import { toUnits } from '../amount.ts';
import type { Findings } from '../find.ts';
import { type Party, own } from '../network.ts';
import { testnet } from './nets.ts';
import { flags } from './options.ts';
import { say } from './say.ts';
import { ask, askKey } from './terminal.ts';

/** Takes the answer from an option, or asks until there is one that makes sense. Whoever says
 * yes to everything gets the usual answer. */
export async function want<T>(
  flag: string | undefined,
  question: string,
  parse: (text: string) => T | Promise<T>,
  usual?: string,
): Promise<T> {
  const given = flag ?? (flags.yes ? usual : undefined);
  if (given !== undefined) return parse(given);
  for (;;) {
    const text = (await ask(usual ? `${question} [${usual}]` : question)) || usual || '';
    try {
      return await parse(text);
    } catch (error) {
      say(`  ${(error as Error).message}`);
    }
  }
}

export async function sure(code: string): Promise<void> {
  if (flags.yes) return;
  const answer = await ask(`Type ${code} to go on:`);
  if (answer !== code) throw new Error('Nothing was changed.');
}

/**
 * Somebody is about to trust a look that was not complete with their money. Whoever says yes to
 * everything has not said yes to that.
 */
export async function accept({ complete, allowancesSince }: Findings): Promise<void> {
  if (complete || flags.unsure) return;
  const since = allowancesSince.toLocaleString('en');
  const why = `An allowance from before ledger ${since} may still be alive`;
  if (flags.yes) throw new Error(`\n${why}. To go on all the same, add --unsure`);
  const answer = await ask(`${why}. Type "unsure" to go on all the same:`);
  if (answer !== 'unsure') throw new Error('Nothing was changed.');
}

// ---- What an answer has to look like ----

export function address(text: string): string {
  if (!StrKey.isValidEd25519PublicKey(text)) throw new Error(`Not an account address: ${text}`);
  return text;
}

/** An account that can take XLM. */
export async function existing(text: string): Promise<string> {
  if (!(await testnet.account(address(text)))) throw new Error(`There is no account ${text}`);
  return text;
}

/** An amount above zero. */
export function something(text: string): bigint {
  const amount = toUnits(text.replaceAll(',', ''));
  if (amount === 0n) throw new Error('That is nothing.');
  return amount;
}

export function wholeNumber(text: string): number {
  if (!/^[1-9]\d{0,3}$/.test(text)) throw new Error(`Not a number of days: ${text}`);
  return Number(text);
}

// ---- Keys ----

export function keysFromScript(): Keypair[] | undefined {
  const words = process.env.DUDKEY_KEYS?.split(/[\s,]+/).filter(Boolean);
  return words?.map((word) => Keypair.fromSecret(word));
}

/** The account of a key that a script has, or that somebody types in. */
export async function somebody(question: string): Promise<Party> {
  const key = keysFromScript()?.[0] ?? (await askKey(question));
  if (!key) throw new Error('This does not work without a key.');
  return own(key);
}

/** The same for somebody who only needs XLM. Whoever has no account gets a new one. */
export async function whoPays(question: string): Promise<Party> {
  const whole = `${question}, or nothing for a new one with test XLM:`;
  const key = keysFromScript()?.[0] ?? (flags.yes ? undefined : await askKey(whole));
  if (key) return own(key);
  const newcomer = await passerBy();
  say(`A new account with test XLM pays. Its key: ${newcomer.keys[0]!.secret()}\n`);
  return newcomer;
}

/** A new account with free test XLM, to pay for a transaction that anybody may send. */
export async function passerBy(): Promise<Party> {
  const newcomer = own(Keypair.random());
  await testnet.fund(newcomer.address);
  return newcomer;
}

/** Asks for keys of the issuer until they weigh enough. The network refuses more than it needs. */
export async function keysFor(
  signers: { key: string; weight: number }[],
  need: number,
  given = keysFromScript(),
): Promise<Keypair[]> {
  const chosen = new Map<number, Keypair>();
  const weigh = () => [...chosen.keys()].reduce((sum, at) => sum + signers[at]!.weight, 0);
  while (weigh() < need) {
    const left = chosen.size > 0 ? ` (${weigh()} of ${need} so far)` : '';
    // A script has given all it has. Nobody is there to ask for more.
    const nobody = given && !stdin.isTTY;
    const key =
      given?.shift() ?? (nobody ? undefined : await askKey(`Secret key of the issuer${left}:`));
    if (!key) throw new Error(`These keys weigh ${weigh()}, and the issuer needs ${need}.`);
    const at = signers.findIndex((signer) => signer.key === key.publicKey());
    if (at >= 0) chosen.set(at, key);
    else say('  This key does not count for the issuer.');
  }
  // Heavy ones first, and no more than it takes.
  const heavy = [...chosen].sort(([a], [b]) => signers[b]!.weight - signers[a]!.weight);
  let sum = 0;
  return heavy.filter(([at]) => sum < need && (sum += signers[at]!.weight)).map(([, key]) => key);
}
