/**
 * Answers of the real networks, kept in test/recorded so that the tests need no
 * network and always see the same ledger. To record them again:
 *
 *   RECORD=1 npm test
 */

import { readFile, writeFile } from 'node:fs/promises';

interface Kept {
  status: number;
  ledger: string | null;
  body: unknown;
}

const real = globalThis.fetch;

/** Runs `task` while the network answers from the file `name`. */
export async function recorded<T>(name: string, task: () => Promise<T>): Promise<T> {
  const file = new URL(`recorded/${name}.json`, import.meta.url);
  const recording = process.env.RECORD === '1';
  const kept: Record<string, Kept> = recording ? {} : JSON.parse(await readFile(file, 'utf8'));
  globalThis.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    const question = init?.body ? `${url} ${init.body}` : url;
    if (recording) {
      const answer = await real(input, init);
      const { status, headers } = answer;
      kept[question] = { status, ledger: headers.get('latest-ledger'), body: await answer.json() };
    }
    const known = kept[question];
    if (!known) throw new Error(`Nobody recorded an answer to ${question}`);
    const headers = known.ledger ? { 'latest-ledger': known.ledger } : undefined;
    return Response.json(known.body, { status: known.status, ...(headers && { headers }) });
  };
  try {
    const result = await task();
    if (recording) await writeFile(file, `${JSON.stringify(kept, null, 1)}\n`);
    return result;
  } finally {
    globalThis.fetch = real;
  }
}
