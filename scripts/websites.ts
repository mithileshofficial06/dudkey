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
import type { Census } from '../src/census.ts';
import { sleep } from '../src/network.ts';

/** There will never be more than `most` of a token, said the website at that time. */
export type Told = Pick<Census['promised'][number], 'token' | 'site' | 'most' | 'readAt'>;
/** Node says in a short code what went wrong. */
type Coded = Error & { code?: string };

/** The network has no room for more of any token. Whoever promises that promises nothing. */
const MOST_OF_ALL = 922_337_203_685;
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

/** What a website promises about these tokens, and in a few words how the question went. */
export async function ask(
  site: string,
  tokens: string[],
  last: Told[],
  read = tomlOf,
): Promise<{ promises: Told[]; outcome: string }> {
  try {
    return { promises: promisesIn(await read(site), site, tokens), outcome: 'has a file' };
  } catch (error) {
    const { message, code, cause } = error as Coded & { cause?: Coded };
    if (GONE.test(message)) return { promises: [], outcome: 'has none' };
    const promises = last.filter((one) => one.site === site && tokens.includes(one.token));
    return { promises, outcome: code ?? cause?.code ?? message.split(/ - |: /)[0]! };
  }
}

function promisesIn(file: StellarToml.Api.StellarToml, site: string, tokens: string[]): Told[] {
  const readAt = new Date().toISOString();
  return [file.CURRENCIES ?? []].flat().flatMap((currency) => {
    const token = `${currency.code}:${currency.issuer}`;
    const most = Number(currency.fixed_number ?? currency.max_number);
    // Anybody can write about the tokens of others. Those do not name this website.
    if (!tokens.includes(token) || !(most > 0 && most < MOST_OF_ALL)) return [];
    return { token, site, most: fromUnits(toUnits(most.toFixed(7))), readAt };
  });
}
