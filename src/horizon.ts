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
export async function getJson<T>(url: string, since = 0): Promise<T> {
  let refusals = 0;
  const deadline = Date.now() + 60_000;
  for (;;) {
    const response = await fetch(url, { cache: 'no-store' }).catch(() => undefined);
    // Horizon does not know an account that was deleted. It has no offers then.
    const unknown = response?.status === 404;
    if (response?.ok || unknown) {
      const ledger = response.headers.get('latest-ledger');
      if (Number(ledger) >= since || (unknown && ledger === null)) {
        return unknown ? ({ _embedded: { records: [] } } as T) : response.json();
      }
      if (Date.now() > deadline) throw new Error('Horizon is too far behind the ledger');
      await sleep(1500);
      continue;
    }
    const { status = 503 } = response ?? {};
    const [tries, pause] = status === 429 ? [6, 5000] : status >= 500 ? [4, 1000] : [0, 0];
    if (++refusals >= tries) {
      throw new Error(response ? `Horizon said ${status}` : 'The network gave no answer');
    }
    await sleep(pause * refusals);
  }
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
