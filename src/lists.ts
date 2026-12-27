/**
 * The lists of tokens that wallets and exchanges share (SEP-42). They say who has made a token, and
 * a wallet calls it verified if it is on one. Whether more of it can be made is not on them. This
 * looks at each token of such a list, and writes the answer into the field that the standard has for
 * notes. So whoever keeps a list, or shows one, needs nothing new for it.
 */

import type { Asset } from '@stellar/stellar-sdk';
import { pretty } from './amount.ts';
import { countKeys } from './find.ts';
import type { Net } from './network.ts';
import { type Report, type Verdict, byContract, inspect } from './report.ts';
import { parseToken } from './token.ts';
import { lookAtAll } from './watch.ts';

/** One token on a list. It has an issuer, or it is a contract of its own. */
export interface Listed {
  code?: string;
  issuer?: string;
  contract?: string;
  name?: string;
  org?: string;
  domain?: string;
  icon?: string;
  decimals?: number;
  comment?: string;
}

export interface TokenList {
  name: string;
  provider: string;
  description?: string;
  version: string;
  network?: string;
  feedback?: string;
  assets: Listed[];
}

/** The standard has room for so many letters in a note. */
const LONGEST_NOTE = 150;

const ISSUES = 'https://github.com/mithileshofficial06/dudkey/issues';

/** With these we looked everywhere and found no way to make more. */
const FINAL: Verdict[] = ['locked', 'sealed', 'backed'];
export const isFinal = ({ verdict }: Pick<Report, 'verdict'>) => FINAL.includes(verdict);

/** Reads a list. Names, pictures and all the rest stay as they are. */
export function parseList(text: string): TokenList {
  let list: Partial<TokenList> | undefined;
  try {
    list = JSON.parse(text);
  } catch {
    // It is something else, such as a page that says "not found".
  }
  const assets = list?.assets;
  const isList = Array.isArray(assets) && assets.length > 0;
  if (!isList || assets.some((one) => typeof one !== 'object' || one === null)) {
    throw new Error('This is no list of tokens. Wallets share them in the form of SEP-42');
  }
  return list as TokenList;
}

/** CODE:ISSUER, or nothing for a contract of its own: nobody can know how that one makes more. */
function nameOf({ code, issuer }: Listed): string | undefined {
  try {
    parseToken(`${code}:${issuer}`);
    return `${code}:${issuer}`;
  } catch {
    return undefined;
  }
}

/** The tokens of a list that Dudkey can look at, each of them once. */
export const tokensOn = ({ assets }: TokenList): string[] => [
  ...new Set(assets.flatMap((one) => nameOf(one) ?? [])),
];

/** The website that a list names for a token. The name alone can belong to several. */
export const siteOn = ({ assets }: TokenList, token: string): string | undefined =>
  assets.find((one) => nameOf(one) === token)?.domain || undefined;

/** In one sentence whether more can be made, and when we looked. */
export function noteOf(report: Report): string {
  const day = new Date(report.time * 1000).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  // Some say Sept, and some say Sep.
  return `${inShort(report)} Dudkey, ${day.replace('Sept', 'Sep')}`;
}

function inShort({ verdict, ways, backing }: Report): string {
  const open = countKeys(ways);
  switch (verdict) {
    case 'sealed':
    case 'backed':
      return `We found no way to make more, and ${pretty(backing.issuer + backing.others)} XLM say so.`;
    case 'locked':
      return 'We found no way to make more.';
    case 'unsure':
      return 'We found no way to make more so far. An old allowance may be missing.';
    case 'leaking':
      if (byContract(ways)) return 'Its issuer is locked, but a contract can make more.';
      return `Its issuer is locked, but ${open === 1 ? 'one way to make more is' : `${open} ways to make more are`} open.`;
    case 'open':
      return 'More can be made: its issuer has a key.';
    case 'broken':
      return 'Somebody has shown that its promise was false.';
  }
}

/**
 * The same list with a note about each token that has one in `notes`. What the list says itself
 * comes first, and is never cut short: it may be a warning.
 */
export function addNotes(list: TokenList, notes: Map<string, string>): TokenList {
  const assets = list.assets.map((one) => {
    const note = notes.get(nameOf(one) ?? '');
    const comment = [one.comment, note].filter(Boolean).join(' ');
    return note && comment.length <= LONGEST_NOTE ? { ...one, comment } : one;
  });
  return { ...list, assets };
}

/**
 * A list of its own with those tokens of which we found no way to make more. A wallet calls all that
 * is on a list verified. So this one takes only what `lists` have looked at, and not every locked
 * token of the ledger, among which are copies of well-known ones.
 */
export function onlyFinal(
  lists: TokenList[],
  reports: Map<string, Pick<Report, 'verdict'>>,
  passphrase: string,
  day: Date,
): TokenList {
  const found = new Map<string, Listed>();
  for (const one of lists.flatMap(({ assets }) => assets)) {
    const name = nameOf(one);
    const report = name && reports.get(name);
    if (!report || !isFinal(report) || found.has(name)) continue;
    found.set(name, tidy(one, parseToken(name).contractId(passphrase)));
  }
  if (found.size === 0) throw new Error('None of these tokens is final');
  const date = day.toISOString().slice(0, 10);
  const [year, month, dayOfMonth] = date.split('-');
  return {
    name: 'No key found, by Dudkey',
    provider: 'Dudkey',
    description:
      `Tokens of well-known lists of which we found no way to make more. Read on ${date}. ` +
      'This is about how many there are, not about what they are worth.',
    version: `${year}.${month}${dayOfMonth}`,
    network: 'public',
    feedback: ISSUES,
    assets: [...found.values()],
  };
}

/** Not every list keeps to the standard. Ours has to, or a wallet does not take it. */
function tidy({ code, issuer, name, org, domain, icon, decimals = 7 }: Listed, contract: string) {
  const fits = (text: string | undefined) => text && /^[\w .,\-@]{5,30}$/.test(text) && text;
  const site = domain && /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z0-9-]+$/.test(domain) && domain;
  return {
    code: code!,
    issuer: issuer!,
    contract,
    name: fits(name) || `${code} token`,
    org: fits(org) || fits(domain) || 'Unknown',
    ...(site && { domain: site }),
    ...(icon && URL.canParse(icon) && { icon }),
    decimals,
  };
}

/** Looks at each of them. Servers have bad minutes, so whoever got no answer asks once more. */
export async function inspectAll(
  net: Net,
  tokens: string[],
  look: (net: Net, token: Asset) => Promise<Report> = inspect,
): Promise<{ reports: Map<string, Report>; failed: Map<string, string> }> {
  const lookAt = (name: string) => look(net, parseToken(name));
  const answers = await lookAtAll(tokens, lookAt);
  const missing = tokens.filter((name) => answers.get(name) instanceof Error);
  for (const [name, answer] of await lookAtAll(missing, lookAt)) answers.set(name, answer);

  const reports = new Map<string, Report>();
  const failed = new Map<string, string>();
  for (const [name, answer] of answers) {
    if (answer instanceof Error) failed.set(name, answer.message);
    else reports.set(name, answer);
  }
  return { reports, failed };
}
