/** Horizon, the network's own database. It knows who offers what, and who holds how much. */

import { sleep } from './network.ts';

/** What Horizon puts on one page. */
export const RECORDS_PER_PAGE = 200;

/** Everything that Horizon has to say on a question with a `limit`, one page at a time. */
export async function* pagesOf<T>(question: string, since = 0): AsyncGenerator<T[]> {
  let url: string | undefined = question;
  while (url) {
    const { _embedded, _links }: Page<T> = await getJson(url, since);
    yield _embedded.records;
    // It links to a next page even after the last one, so a page that is not full is the end.
    url = _embedded.records.length === RECORDS_PER_PAGE ? _links.next.href : undefined;
  }
}

/** One answer. Horizon is a little behind, so this waits until it has seen the ledger `since`. */
export const getJson = async <T>(url: string, since = 0): Promise<T> =>
  (await ask<T>(url, since, false))!;

/**
 * The same about one account or one transaction. Nothing, if Horizon itself says that it has never
 * heard of it. To all other questions it has an empty list then. A 404 to one of those is a failure,
 * and must not pass for "there are no offers".
 */
export const ifKnown = <T>(url: string): Promise<T | undefined> => ask<T>(url, 0, true);

async function ask<T>(url: string, since: number, mayBeUnknown: boolean): Promise<T | undefined> {
  let refusals = 0;
  const deadline = Date.now() + 60_000;
  for (;;) {
    let response = await fetch(url, { cache: 'no-store' }).catch(() => undefined);
    if (response?.ok) {
      if (Number(response.headers.get('latest-ledger')) >= since) {
        const answer = (await response.json().catch(() => undefined)) as T | undefined;
        if (answer) return answer;
        // The line broke in the middle of it, which is as good as no answer.
        response = undefined;
      } else {
        if (Date.now() > deadline) throw new Error('Horizon is too far behind the ledger');
        await sleep(1500);
        continue;
      }
    }
    const { status = 503 } = response ?? {};
    if (mayBeUnknown && status === 404 && (await isHorizons(response!))) return undefined;
    // Too busy, down for half a minute, or one of its machines does not know yet what the others know.
    const [tries, pause] =
      status === 429 ? [6, 5000] : status >= 500 ? [8, 1000] : status === 404 ? [4, 1000] : [0, 0];
    if (++refusals >= tries) {
      throw new Error(response ? `Horizon said ${status}` : 'The network gave no answer');
    }
    await sleep(pause * refusals);
  }
}

/** Whether a 404 is from Horizon itself. Whatever stands in front of it can say 404 as well. */
async function isHorizons(response: Response): Promise<boolean> {
  const said: unknown = await response.json().catch(() => undefined);
  return /\/not_found$/.test(String((said as { type?: unknown } | undefined)?.type));
}

export interface Page<T> {
  _links: { next: { href: string } };
  _embedded: { records: T[] };
}

export interface NamedAsset {
  asset_type: string;
  asset_code?: string;
  asset_issuer?: string;
}

export interface Offer {
  id: string;
  selling: NamedAsset;
  buying: NamedAsset;
  /** Of what it sells. */
  amount: string;
  price: string;
}
