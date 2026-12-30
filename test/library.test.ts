/** dudkey.js is for the code of others. They get types with it, and nobody can check those for them. */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type * as Types from '../web/public/dudkey.d.ts';
import type * as Library from '../web/src/dudkey.ts';

// `npm run check` fails here if the types promise something that the library does not have, or
// if they leave something out.
export const has = (library: typeof Library): typeof Types => library;
export const tells = (types: typeof Types): typeof Library => types;

const file = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('whatever our examples import is there', () => {
  const types = file('../web/public/dudkey.d.ts');
  const there = [...types.matchAll(/^export function (\w+)/gm)].map(([, name]) => name!);
  const examples = ['../docs/details.md', '../examples/listing-desk/desk.js'].map(file).join('\n');
  const uses = /import \{([^}]+)\} from '(?:https:\S+\/dudkey\.js|dudkey)'/g;
  const used = [...examples.matchAll(uses)].flatMap(([, names]) => names!.split(','));
  assert.ok(used.length >= 6, `found only ${used.length}`);
  for (const name of used) assert.ok(there.includes(name.trim()), name);
});
