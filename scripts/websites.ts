/**
 * What teams say about their tokens on their websites, in the file stellar.toml (SEP-1).
 *
 * A hundred websites and more do not give that file to computers in certain data centres, and
 * GitHub has some there. But a website that does not answer has taken nothing back. So what it
 * said last still counts.
 */

import { Resolver } from 'node:dns/promises';
import { StellarToml } from '@stellar/stellar-sdk';
import { fromUnits, toUnits } from '../src/amount.ts';
import type { Said, Told } from '../src/census.ts';
import { sleep } from '../src/network.ts';

type Currency = StellarToml.Api.Currency;
/** Node says in a short code what went wrong. */
type Coded = Error & { code?: string };

/** The network has no room for more of any token. Whoever promises that promises nothing. */
const MOST_OF_ALL = toUnits('922337203685');
/** There is no such name, or no such file. */
const GONE = /ENOTFOUND|ENODATA|status code 4(04|10)/;
/** The same, or it turns us away, or nobody can read the file. Asking again does not help. */
const FINAL = /ENOTFOUND|ENODATA|status code 4[01]\d|invalid/i;

const dns = new Resolver({ timeout: 3000, tries: 3 });

async function tomlOf(site: string): Promise<StellarToml.Api.StellarToml> {
  for (let attempt = 1; ; attempt++) {
    try {
      // Without this, the names that are gone hold up the others. Node looks up four at a time.
      await dns.resolve4(new URL(`https://${site}`).hostname);
      return await StellarToml.Resolver.resolve(site, { timeout: 15_000, allowedRedirects: 3 });
    } catch (error) {
      if (attempt === 3 || FINAL.test((error as Error).message)) throw error;
      await sleep(4000 * attempt);
    }
  }
}

export interface Asked {
  promises: Told[];
  /** How many of the tokens the file names at all, with a promise or without one. */
  named: number;
  /** In a few words how the question went. */
  outcome: string;
}

/** What a website promises about these tokens. `last` is what the count before this one knew. */
export async function ask(
  site: string,
  tokens: string[],
  last: Told[],
  read = tomlOf,
): Promise<Asked> {
  try {
    const { CURRENCIES = [] } = await read(site);
    // Anybody can write about the tokens of others. Those do not name this website.
    const about = Map.groupBy([CURRENCIES].flat(), ({ code, issuer }) => `${code}:${issuer}`);
    const known = tokens.filter((token) => about.has(token));
    const promises = known.flatMap((token) => {
      const said = about.get(token)!.flatMap(promiseIn);
      if (said.length === 0) return [];
      // Whoever says two different things is held to the larger number.
      const { kind, most } = said.reduce((a, b) => (b.most > a.most ? b : a));
      const now = { kind, most: fromUnits(most), readAt: new Date().toISOString() };
      const before = otherNumbers(
        now.most,
        last.filter((one) => one.token === token),
      );
      return { token, site, ...now, confirmed: true, ...(before.length > 0 && { before }) };
    });
    return { promises, named: known.length, outcome: 'has a file' };
  } catch (error) {
    const { message, code, cause } = error as Coded & { cause?: Coded };
    if (GONE.test(message)) return { promises: [], named: 0, outcome: 'has none' };
    const promises = last
      .filter((one) => one.site === site && tokens.includes(one.token))
      .map((one) => ({ ...one, confirmed: false }));
    const outcome = code ?? cause?.code ?? message.split(/ - |: /)[0]!;
    return { promises, named: promises.length, outcome };
  }
}

/** The numbers that the website gave before this one. Its team can change them at any time. */
const otherNumbers = (now: string, last: Told[]): Said[] =>
  last.flatMap(({ kind, most, readAt, before = [] }) =>
    most === now ? before : [...before, { kind, most, readAt }],
  );

/** "There will only ever be 100 billion AQUA tokens in existence", as SEP-1 suggests it. */
const SENTENCE = /\bonly ever be (\d[\d,]*(?:\.\d+)?)(?: (thousand|million|billion))? (\w+)/i;
const TIMES = { thousand: 1_000n, million: 1_000_000n, billion: 1_000_000_000n };

/**
 * The number that a team ties itself to. SEP-1 has a field for a number that never changes and
 * one for a number that is never passed. Those are two promises, so they are kept apart.
 */
function promiseIn(currency: Currency): { kind: Told['kind']; most: bigint }[] {
  const { fixed_number, max_number, is_unlimited, conditions, code } = currency;
  if (is_unlimited === true) return [];
  const said = (kind: Told['kind'], most: bigint | undefined) =>
    most && most > 0n && most < MOST_OF_ALL ? [{ kind, most }] : [];
  const fields = [...said('fixed', unitsIn(fixed_number)), ...said('max', unitsIn(max_number))];
  if (fields.length > 0) return fields;
  const [, number = '', size = '', what = ''] = SENTENCE.exec(String(conditions ?? '')) ?? [];
  // Many files still have the example of SEP-1 in them, which is about goats.
  if (what !== code && !/^(tokens?|coins?|units?)$/i.test(what)) return [];
  const times = TIMES[size.toLowerCase() as keyof typeof TIMES] ?? 1n;
  return said('sentence', (unitsIn(number) ?? 0n) * times);
}

/** Files have numbers, and numbers in quotes. Nothing, if it is something else. */
function unitsIn(value: unknown): bigint | undefined {
  const text = typeof value === 'number' ? value.toFixed(7) : String(value).replaceAll(',', '');
  return /^\d+(\.\d{1,7})?$/.test(text) ? toUnits(text) : undefined;
}
