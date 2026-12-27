/**
 * Looks at every token of the lists that a new Varial wallet starts with, and writes down of which
 * more can be made. The page and the README show that. Those of which we found no way to make more
 * become a list of their own, which a wallet can take by its address.
 *
 *   node scripts/lists.ts
 *
 * It changes nothing if a list or a token does not answer: half of an answer would look like all.
 */

import { readFile, writeFile } from 'node:fs/promises';
import { mainnet } from '../src/commands/nets.ts';
import {
  inspectAll,
  isFinal,
  noteOf,
  onlyFinal,
  parseList,
  siteOn,
  tokensOn,
} from '../src/lists.ts';

/** In the order of the wallet: https://github.com/stellar/freighter, asset-list.ts */
const LISTS = [
  { by: 'Stellar', url: 'https://assets.stellar.org/assetlist.json' },
  {
    by: 'Soroswap',
    url: 'https://raw.githubusercontent.com/soroswap/token-list/main/tokenList.json',
  },
  { by: 'StellarExpert', url: 'https://api.stellar.expert/explorer/public/asset-list/top50' },
  { by: 'LOBSTR', url: 'https://lobstr.co/api/v1/sep/assets/curated.json' },
];

const at = (path: string) => new URL(`../data/${path}`, import.meta.url);
const write = (path: string, value: object) =>
  writeFile(at(path), `${JSON.stringify(value, undefined, 1)}\n`);

const lists = await Promise.all(
  LISTS.map(async ({ by, url }) => {
    const answer = await fetch(url);
    if (!answer.ok) throw new Error(`${url} says ${answer.status}`);
    return { by, url, list: parseList(await answer.text()) };
  }),
);
const names = [...new Set(lists.flatMap(({ list }) => tokensOn(list)))];
console.log(`${names.length} tokens on ${lists.length} lists. This takes about two minutes.`);
const { reports, failed } = await inspectAll(mainnet, names);
if (failed.size > 0) {
  for (const [name, why] of failed) console.error(`No answer about ${name}: ${why}`);
  throw new Error('Nothing was written');
}

const day = new Date();
const tokens = [...reports].map(([token, report]) => ({
  token,
  on: lists.filter(({ list }) => tokensOn(list).includes(token)).map(({ by }) => by),
  site: lists.map(({ list }) => siteOn(list, token)).find((site) => site !== undefined),
  trustlines: report.trustlines,
  verdict: report.verdict,
  note: noteOf(report),
}));
const final = onlyFinal(
  lists.map(({ list }) => list),
  reports,
  mainnet.network.passphrase,
  day,
);
await write('lists.json', {
  readAt: day.toISOString(),
  lists: lists.map(({ by, url, list }) => ({
    by,
    url,
    name: list.name,
    entries: list.assets.length,
    tokens: tokensOn(list).length,
    notes: list.assets.filter(({ comment }) => comment).length,
  })),
  tokens,
});
await write('final-list.json', final);
const size = (await readFile(at('final-list.json'))).length;
console.log(
  `More can be made of ${tokens.filter(({ verdict }) => verdict === 'open' || verdict === 'leaking').length}. ` +
    `Of ${tokens.filter(isFinal).length} we found no way. Their list has ${Math.round(size / 1000)} KB.`,
);
